"""Deterministic source mutations and in-memory fault injection for tests.

Mutation callbacks are supplied by the caller. This module does not execute source,
launch processes, modify files, or perturb external services.
"""

from __future__ import annotations

import io
import threading
import tokenize
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from enum import StrEnum


class MutationStatus(StrEnum):
    KILLED = "killed"
    SURVIVED = "survived"
    ERROR = "error"


@dataclass(frozen=True)
class SourceMutation:
    mutation_id: str
    line: int
    column: int
    offset: int
    original: str
    replacement: str

    def apply(self, source: str) -> str:
        if not isinstance(source, str):
            raise TypeError("source must be text")
        if source[self.offset : self.offset + len(self.original)] != self.original:
            raise ValueError("mutation does not match the supplied source")
        return (
            source[: self.offset]
            + self.replacement
            + source[self.offset + len(self.original) :]
        )


@dataclass(frozen=True)
class MutationTestResult:
    mutation_id: str
    line: int
    original: str
    replacement: str
    status: MutationStatus
    error_type: str | None = None


@dataclass(frozen=True)
class MutationReport:
    baseline_passed: bool
    results: tuple[MutationTestResult, ...]

    @property
    def killed_count(self) -> int:
        return sum(result.status is MutationStatus.KILLED for result in self.results)

    @property
    def survived_count(self) -> int:
        return sum(result.status is MutationStatus.SURVIVED for result in self.results)

    @property
    def error_count(self) -> int:
        return sum(result.status is MutationStatus.ERROR for result in self.results)

    @property
    def mutation_score(self) -> float | None:
        evaluated = self.killed_count + self.survived_count
        return self.killed_count / evaluated if evaluated else None


class MutationHarness:
    """Generate bounded, token-aware mutants and pass them to a caller-owned test runner."""

    _REPLACEMENTS = {
        "==": "!=",
        "!=": "==",
        "<": ">=",
        ">=": "<",
        ">": "<=",
        "<=": ">",
        "True": "False",
        "False": "True",
    }

    def __init__(self, *, max_source_bytes: int = 1_000_000, max_mutations: int = 256) -> None:
        if (
            not isinstance(max_source_bytes, int)
            or isinstance(max_source_bytes, bool)
            or max_source_bytes <= 0
        ):
            raise ValueError("max_source_bytes must be a positive integer")
        if (
            not isinstance(max_mutations, int)
            or isinstance(max_mutations, bool)
            or max_mutations <= 0
        ):
            raise ValueError("max_mutations must be a positive integer")
        self.max_source_bytes = max_source_bytes
        self.max_mutations = max_mutations

    def generate_mutations(self, source: str) -> tuple[SourceMutation, ...]:
        if not isinstance(source, str):
            raise TypeError("source must be text")
        if len(source.encode("utf-8")) > self.max_source_bytes:
            raise ValueError("source exceeds max_source_bytes")

        lines = source.splitlines(keepends=True)
        line_offsets: list[int] = []
        offset = 0
        for line in lines:
            line_offsets.append(offset)
            offset += len(line)

        mutations: list[SourceMutation] = []
        try:
            tokens = tokenize.generate_tokens(io.StringIO(source).readline)
            for token in tokens:
                replacement = self._REPLACEMENTS.get(token.string)
                if replacement is None or token.type not in {tokenize.OP, tokenize.NAME}:
                    continue
                line, column = token.start
                mutation_offset = line_offsets[line - 1] + column
                mutations.append(
                    SourceMutation(
                        mutation_id=f"{line}:{column}:{token.string}->{replacement}",
                        line=line,
                        column=column,
                        offset=mutation_offset,
                        original=token.string,
                        replacement=replacement,
                    )
                )
                if len(mutations) > self.max_mutations:
                    raise ValueError("source exceeds max_mutations")
        except (tokenize.TokenError, IndentationError) as exc:
            raise ValueError(f"source could not be tokenized: {type(exc).__name__}") from exc
        return tuple(mutations)

    def run(
        self,
        source: str,
        test_runner: Callable[[str], bool],
    ) -> MutationReport:
        """Run caller-provided tests against source and each mutant.

        The callback must return a bool; True means its tests pass. Mutant callback
        exceptions are reported by type and counted as errors, not killed mutants.
        """
        if not callable(test_runner):
            raise TypeError("test_runner must be callable")
        if test_runner(source) is not True:
            raise ValueError("baseline tests must pass before mutation testing")

        results: list[MutationTestResult] = []
        for mutation in self.generate_mutations(source):
            try:
                passed = test_runner(mutation.apply(source))
                if not isinstance(passed, bool):
                    raise TypeError("test_runner must return bool")
            except Exception as exc:
                status = MutationStatus.ERROR
                error_type = type(exc).__name__
            else:
                status = MutationStatus.SURVIVED if passed else MutationStatus.KILLED
                error_type = None
            results.append(
                MutationTestResult(
                    mutation_id=mutation.mutation_id,
                    line=mutation.line,
                    original=mutation.original,
                    replacement=mutation.replacement,
                    status=status,
                    error_type=error_type,
                )
            )
        return MutationReport(baseline_passed=True, results=tuple(results))


class ChaosFaultInjector:
    """Trigger configured, one-shot in-memory fault points without touching the host."""

    MAX_FAULT_POINTS = 1000

    def __init__(self, fault_points: Iterable[str] = ()) -> None:
        points = tuple(fault_points)
        if len(points) > self.MAX_FAULT_POINTS:
            raise ValueError("too many configured fault points")
        if any(
            not isinstance(point, str) or not point.strip() or "\x00" in point
            for point in points
        ):
            raise ValueError("fault points must be non-empty strings without NUL bytes")
        if len(set(points)) != len(points):
            raise ValueError("fault points must be unique")
        self._configured = frozenset(points)
        self._triggered: set[str] = set()
        self._lock = threading.Lock()

    def trigger(self, point: str) -> bool:
        """Return True once for a configured point; does not itself raise or cause damage."""
        if not isinstance(point, str) or not point.strip() or "\x00" in point:
            raise ValueError("point must be a non-empty string without NUL bytes")
        with self._lock:
            if point not in self._configured or point in self._triggered:
                return False
            self._triggered.add(point)
            return True

    def report(self) -> dict[str, tuple[str, ...]]:
        with self._lock:
            return {
                "configured": tuple(sorted(self._configured)),
                "triggered": tuple(sorted(self._triggered)),
                "pending": tuple(sorted(self._configured - self._triggered)),
            }
