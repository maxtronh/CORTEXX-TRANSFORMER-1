"""Bounded, non-executing Python AST indexer for a local symbol/reference graph.

The output is a CORTEXX JSON graph, not a protobuf-compatible SCIP index.
"""

from __future__ import annotations

import ast
import os
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass(frozen=True)
class SymbolRecord:
    symbol_id: str
    name: str
    qualified_name: str
    kind: str
    path: str
    line: int
    end_line: int
    parent_symbol_id: str | None


@dataclass(frozen=True)
class SymbolReference:
    source_symbol_id: str
    target_symbol_id: str | None
    name: str
    kind: str
    path: str
    line: int


@dataclass(frozen=True)
class IndexDiagnostic:
    path: str
    code: str
    message: str


@dataclass(frozen=True)
class CodeIndex:
    format: str
    files_scanned: int
    files_indexed: int
    symbols: tuple[SymbolRecord, ...]
    references: tuple[SymbolReference, ...]
    diagnostics: tuple[IndexDiagnostic, ...]

    def to_dict(self) -> dict[str, Any]:
        return {
            "format": self.format,
            "files_scanned": self.files_scanned,
            "files_indexed": self.files_indexed,
            "symbols": [
                {
                    "symbol_id": item.symbol_id,
                    "name": item.name,
                    "qualified_name": item.qualified_name,
                    "kind": item.kind,
                    "path": item.path,
                    "line": item.line,
                    "end_line": item.end_line,
                    "parent_symbol_id": item.parent_symbol_id,
                }
                for item in self.symbols
            ],
            "references": [
                {
                    "source_symbol_id": item.source_symbol_id,
                    "target_symbol_id": item.target_symbol_id,
                    "name": item.name,
                    "kind": item.kind,
                    "path": item.path,
                    "line": item.line,
                }
                for item in self.references
            ],
            "diagnostics": [
                {"path": item.path, "code": item.code, "message": item.message}
                for item in self.diagnostics
            ],
        }


@dataclass(frozen=True)
class _RawReference:
    source_symbol_id: str
    target_name: str
    kind: str
    path: str
    line: int


class _ModuleVisitor(ast.NodeVisitor):
    def __init__(self, module_id: str, path: str) -> None:
        self.module_id = module_id
        self.path = path
        self.symbols: list[SymbolRecord] = []
        self.references: list[_RawReference] = []
        self._scope_ids = [module_id]
        self._qualified_names: list[str] = []

    def visit_ClassDef(self, node: ast.ClassDef) -> None:
        self._visit_definition(node, "class")

    def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
        self._visit_definition(node, "function")

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef) -> None:
        self._visit_definition(node, "function")

    def _visit_definition(
        self,
        node: ast.ClassDef | ast.FunctionDef | ast.AsyncFunctionDef,
        kind: str,
    ) -> None:
        qualified_name = ".".join((*self._qualified_names, node.name))
        symbol_id = f"{self.module_id}{qualified_name}"
        self.symbols.append(
            SymbolRecord(
                symbol_id=symbol_id,
                name=node.name,
                qualified_name=qualified_name,
                kind=kind,
                path=self.path,
                line=node.lineno,
                end_line=getattr(node, "end_lineno", node.lineno),
                parent_symbol_id=self._scope_ids[-1],
            )
        )
        for decorator in node.decorator_list:
            self.visit(decorator)
        self._scope_ids.append(symbol_id)
        self._qualified_names.append(node.name)
        for statement in node.body:
            self.visit(statement)
        self._qualified_names.pop()
        self._scope_ids.pop()

    def visit_Call(self, node: ast.Call) -> None:
        target_name = _call_name(node.func)
        if target_name is not None:
            self.references.append(
                _RawReference(
                    source_symbol_id=self._scope_ids[-1],
                    target_name=target_name,
                    kind="call",
                    path=self.path,
                    line=node.lineno,
                )
            )
        self.generic_visit(node)

    def visit_Import(self, node: ast.Import) -> None:
        for alias in node.names:
            self.references.append(
                _RawReference(
                    source_symbol_id=self._scope_ids[-1],
                    target_name=alias.name,
                    kind="import",
                    path=self.path,
                    line=node.lineno,
                )
            )

    def visit_ImportFrom(self, node: ast.ImportFrom) -> None:
        if node.module:
            self.references.append(
                _RawReference(
                    source_symbol_id=self._scope_ids[-1],
                    target_name=node.module,
                    kind="import",
                    path=self.path,
                    line=node.lineno,
                )
            )


class PythonSourceIndexer:
    """Index Python definitions and heuristic call/import edges without executing code."""

    FORMAT = "cortexx-python-ast-graph-v1"
    EXCLUDED_DIRECTORIES = {
        ".git",
        ".mypy_cache",
        ".pytest_cache",
        ".ruff_cache",
        ".venv",
        "__pycache__",
        "node_modules",
        "venv",
    }

    def __init__(self, *, max_files: int = 2000, max_file_bytes: int = 1_000_000) -> None:
        if (
            not isinstance(max_files, int)
            or isinstance(max_files, bool)
            or max_files <= 0
        ):
            raise ValueError("max_files must be a positive integer")
        if (
            not isinstance(max_file_bytes, int)
            or isinstance(max_file_bytes, bool)
            or max_file_bytes <= 0
        ):
            raise ValueError("max_file_bytes must be a positive integer")
        self.max_files = max_files
        self.max_file_bytes = max_file_bytes

    def index(self, root: str | Path) -> CodeIndex:
        root_path = Path(root).resolve(strict=True)
        if not root_path.is_dir():
            raise NotADirectoryError(f"index root is not a directory: {root_path}")

        candidates: list[Path] = []
        diagnostics: list[IndexDiagnostic] = []
        limit_reached = False

        def record_walk_error(exc: OSError) -> None:
            path = "."
            if exc.filename:
                try:
                    path = (
                        Path(exc.filename)
                        .resolve(strict=False)
                        .relative_to(root_path)
                        .as_posix()
                    )
                except (OSError, ValueError):
                    path = "."
            diagnostics.append(
                IndexDiagnostic(path, "walk_error", type(exc).__name__)
            )

        for directory, directories, filenames in os.walk(
            root_path,
            followlinks=False,
            onerror=record_walk_error,
        ):
            current = Path(directory)
            directories[:] = sorted(
                name
                for name in directories
                if name not in self.EXCLUDED_DIRECTORIES
                and not (current / name).is_symlink()
            )
            for filename in sorted(filenames):
                path = current / filename
                if path.suffix != ".py" or path.is_symlink():
                    continue
                if len(candidates) >= self.max_files:
                    limit_reached = True
                    break
                candidates.append(path)
            if limit_reached:
                break

        if limit_reached:
            diagnostics.append(
                IndexDiagnostic(
                    ".",
                    "file_limit_reached",
                    f"Index limited to {self.max_files} files",
                )
            )

        symbols: list[SymbolRecord] = []
        raw_references: list[_RawReference] = []
        module_ids: dict[str, list[str]] = defaultdict(list)
        files_indexed = 0

        for path in candidates:
            relative_path = path.relative_to(root_path).as_posix()
            try:
                with path.open("rb") as source_file:
                    source_bytes = source_file.read(self.max_file_bytes + 1)
            except OSError as exc:
                diagnostics.append(
                    IndexDiagnostic(relative_path, "read_error", type(exc).__name__)
                )
                continue
            if len(source_bytes) > self.max_file_bytes:
                diagnostics.append(
                    IndexDiagnostic(relative_path, "file_size_limit", "File exceeds max_file_bytes")
                )
                continue
            try:
                source = source_bytes.decode("utf-8")
            except UnicodeDecodeError:
                diagnostics.append(
                    IndexDiagnostic(relative_path, "encoding_error", "File is not valid UTF-8")
                )
                continue
            try:
                tree = ast.parse(source, filename=relative_path)
            except SyntaxError as exc:
                diagnostics.append(
                    IndexDiagnostic(
                        relative_path,
                        "syntax_error",
                        f"{exc.msg} at line {exc.lineno or 0}",
                    )
                )
                continue

            module_name = _module_name(relative_path)
            module_id = f"python:{relative_path}::"
            module_ids[module_name].append(module_id)
            module_symbol = SymbolRecord(
                symbol_id=module_id,
                name=module_name.rsplit(".", 1)[-1],
                qualified_name=module_name,
                kind="module",
                path=relative_path,
                line=1,
                end_line=max(1, len(source.splitlines())),
                parent_symbol_id=None,
            )
            visitor = _ModuleVisitor(module_id, relative_path)
            visitor.visit(tree)
            symbols.extend((module_symbol, *visitor.symbols))
            raw_references.extend(visitor.references)
            files_indexed += 1

        definitions_by_name: dict[str, list[SymbolRecord]] = defaultdict(list)
        for symbol in symbols:
            if symbol.kind != "module":
                definitions_by_name[symbol.name].append(symbol)

        references: list[SymbolReference] = []
        for raw in raw_references:
            if raw.kind == "import":
                module_candidates = module_ids.get(raw.target_name, [])
                target = module_candidates[0] if len(module_candidates) == 1 else None
            else:
                candidates_by_name = definitions_by_name.get(raw.target_name.split(".")[-1], [])
                target = candidates_by_name[0].symbol_id if len(candidates_by_name) == 1 else None
            references.append(
                SymbolReference(
                    source_symbol_id=raw.source_symbol_id,
                    target_symbol_id=target,
                    name=raw.target_name,
                    kind=raw.kind,
                    path=raw.path,
                    line=raw.line,
                )
            )

        symbols.sort(key=lambda item: (item.path, item.line, item.qualified_name, item.kind))
        references.sort(key=lambda item: (item.path, item.line, item.kind, item.name))
        diagnostics.sort(key=lambda item: (item.path, item.code, item.message))
        return CodeIndex(
            format=self.FORMAT,
            files_scanned=len(candidates),
            files_indexed=files_indexed,
            symbols=tuple(symbols),
            references=tuple(references),
            diagnostics=tuple(diagnostics),
        )


def _module_name(relative_path: str) -> str:
    parts = list(Path(relative_path).with_suffix("").parts)
    if parts and parts[-1] == "__init__":
        parts.pop()
    return ".".join(parts) or "root"


def _call_name(node: ast.expr) -> str | None:
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        parent = _call_name(node.value)
        return f"{parent}.{node.attr}" if parent else node.attr
    return None
