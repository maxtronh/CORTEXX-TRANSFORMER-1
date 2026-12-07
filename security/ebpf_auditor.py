"""Observation-only audit event collector; it does not load or enforce eBPF policy."""

from __future__ import annotations

import re
import threading
import time
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Any


class AuditorStatus(StrEnum):
    HEALTHY = "healthy"
    DEGRADED = "degraded"
    FAILED = "failed"


ALLOWED_EVENT_TYPES = {
    "process_start",
    "process_terminate",
    "file_open",
    "file_write",
    "file_delete",
    "network_connect",
    "network_disconnect",
    "privilege_change",
}

SECRET_PATTERNS = (
    re.compile(r"(?i)\b(authorization\s*:\s*bearer)\s+\S+"),
    re.compile(r"(?i)\b(bearer)\s+\S+"),
    re.compile(
        r"(?i)\b(password|passwd|secret|token|api[_-]?key)\b(\s*[:=]\s*)[^\s,;]+"
    ),
)


@dataclass(frozen=True)
class AuditEvent:
    sequence: int
    run_id: str
    event_type: str
    timestamp: float
    details: dict[str, Any] = field(default_factory=dict)


class EBPFUnavailableError(RuntimeError):
    """Raised when an actual kernel eBPF probe has not been configured."""


class EBPFEventAuditor:
    """Collect and redact supplied events; collection and enforcement stay separate."""

    observation_only = True
    kernel_ebpf_implemented = False

    def __init__(
        self,
        *,
        secret_values: tuple[str, ...] = (),
        max_timestamp_gap_seconds: float = 30.0,
        degraded_drop_rate: float = 0.01,
        failed_drop_rate: float = 0.25,
    ) -> None:
        if max_timestamp_gap_seconds <= 0:
            raise ValueError("max_timestamp_gap_seconds must be positive")
        if not 0 <= degraded_drop_rate < failed_drop_rate <= 1:
            raise ValueError("drop rate thresholds must satisfy 0 <= degraded < failed <= 1")
        self._secret_values = tuple(value for value in secret_values if value)
        self.max_timestamp_gap_seconds = max_timestamp_gap_seconds
        self.degraded_drop_rate = degraded_drop_rate
        self.failed_drop_rate = failed_drop_rate
        self.events: list[AuditEvent] = []
        self.processed_count = 0
        self.dropped_count = 0
        self.lost_count = 0
        self.source_failed = False
        self._running = False
        self._last_sequence: int | None = None
        self._last_timestamp: float | None = None
        self._run_id: str | None = None
        self.status_history: list[AuditorStatus] = []
        self._lock = threading.RLock()

    def start(self, run_id: str) -> None:
        if not isinstance(run_id, str) or not run_id.strip():
            raise ValueError("run_id is required")
        with self._lock:
            if self._run_id is not None:
                raise RuntimeError("auditor instances are scoped to one run")
            self._running = True
            self._run_id = run_id
            self._last_sequence = None
            self._last_timestamp = None
            self._record_status()

    def stop(self) -> None:
        with self._lock:
            if not self._running:
                raise RuntimeError("auditor is not running")
            self._running = False
            self._record_status()

    def record(
        self,
        sequence: int,
        event_type: str,
        details: dict[str, Any] | None = None,
        *,
        timestamp: float | None = None,
        dropped_since_previous: int = 0,
    ) -> AuditEvent:
        with self._lock:
            if not self._running or self._run_id is None:
                raise RuntimeError("start(run_id) must be called before recording events")
            if event_type not in ALLOWED_EVENT_TYPES:
                raise ValueError(f"unsupported audit event type: {event_type}")
            if sequence < 0 or dropped_since_previous < 0:
                raise ValueError("sequence and dropped count cannot be negative")
            event_time = time.monotonic() if timestamp is None else timestamp
            if event_time < 0:
                raise ValueError("event timestamp cannot be negative")
            sequence_gap = 0
            if self._last_sequence is not None:
                if sequence <= self._last_sequence:
                    raise ValueError("event sequence numbers must increase")
                sequence_gap = max(0, sequence - self._last_sequence - 1)
            self.dropped_count += dropped_since_previous
            self.lost_count += max(sequence_gap, dropped_since_previous)
            if (
                sequence_gap == 0
                and dropped_since_previous == 0
                and self._last_timestamp is not None
                and event_time - self._last_timestamp > self.max_timestamp_gap_seconds
            ):
                self.lost_count += 1
            sanitized = _sanitize(details or {}, self._secret_values)
            event = AuditEvent(
                sequence=sequence,
                run_id=self._run_id,
                event_type=event_type,
                timestamp=event_time,
                details=sanitized,
            )
            self.events.append(event)
            self.processed_count += 1
            self._last_sequence = sequence
            self._last_timestamp = event_time
            self._record_status()
            return event

    def report(self) -> dict[str, Any]:
        with self._lock:
            total = self.processed_count + self.dropped_count
            drop_rate = self.dropped_count / total if total else 0.0
            return {
                "run_id": self._run_id,
                "status": self._status().value,
                "processed_count": self.processed_count,
                "dropped_count": self.dropped_count,
                "lost_count": self.lost_count,
                "drop_rate": drop_rate,
                "observation_only": self.observation_only,
                "kernel_ebpf_implemented": self.kernel_ebpf_implemented,
                "active": self._running,
            }

    def mark_source_failed(self) -> None:
        with self._lock:
            self.source_failed = True
            self._record_status()

    def require_kernel_probe(self) -> None:
        raise EBPFUnavailableError(
            "No kernel eBPF probe is configured; this collector only observes supplied events"
        )

    def _status(self) -> AuditorStatus:
        if self.source_failed:
            return AuditorStatus.FAILED
        total = self.processed_count + self.dropped_count
        drop_rate = self.dropped_count / total if total else 0.0
        if drop_rate >= self.failed_drop_rate:
            return AuditorStatus.FAILED
        if drop_rate >= self.degraded_drop_rate or self.lost_count > 0:
            return AuditorStatus.DEGRADED
        return AuditorStatus.HEALTHY

    def _record_status(self) -> None:
        status = self._status()
        if not self.status_history or self.status_history[-1] != status:
            self.status_history.append(status)


def _sanitize(value: Any, known_secrets: tuple[str, ...]) -> Any:
    if isinstance(value, dict):
        sanitized = {}
        for key, item in value.items():
            safe_key = str(key)
            if any(
                marker in safe_key.upper()
                for marker in ("SECRET", "TOKEN", "PASSWORD", "API_KEY", "CREDENTIAL")
            ):
                sanitized[safe_key] = "[REDACTED]"
            else:
                sanitized[safe_key] = _sanitize(item, known_secrets)
        return sanitized
    if isinstance(value, list):
        return [_sanitize(item, known_secrets) for item in value]
    if isinstance(value, tuple):
        return tuple(_sanitize(item, known_secrets) for item in value)
    if isinstance(value, str):
        redacted = value
        for secret in known_secrets:
            redacted = redacted.replace(secret, "[REDACTED]")
        for pattern in SECRET_PATTERNS:
            redacted = pattern.sub("[REDACTED]", redacted)
        return redacted
    return value
