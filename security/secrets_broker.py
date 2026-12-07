"""In-memory, per-run secret leases with expiry, revocation, and access limits."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import threading
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import UTC, datetime


class SecretAccessError(PermissionError):
    """Raised when a secret lease is absent, expired, revoked, or exhausted."""


@dataclass(frozen=True)
class SecretLease:
    lease_id: str
    run_id: str
    secret_name: str
    access_token: str
    expires_at: str
    max_access_count: int


@dataclass
class _StoredLease:
    public: SecretLease
    token_digest: bytes
    secret: bytearray
    expires_monotonic: float
    access_count: int = 0
    revoked: bool = False
    compromised: bool = False


class SecretsBroker:
    """Issue secrets only to a matching run and opaque lease capability."""

    def __init__(
        self,
        *,
        default_ttl_seconds: int = 300,
        max_ttl_seconds: int = 3600,
        audit_sink: Callable[[dict[str, object]], None] | None = None,
    ) -> None:
        if default_ttl_seconds <= 0 or max_ttl_seconds < default_ttl_seconds:
            raise ValueError("TTL limits must be positive and max_ttl >= default_ttl")
        self.default_ttl_seconds = default_ttl_seconds
        self.max_ttl_seconds = max_ttl_seconds
        self.audit_sink = audit_sink
        self._leases: dict[str, _StoredLease] = {}
        self.audit_events: list[dict[str, object]] = []
        self._lock = threading.RLock()

    def issue(
        self,
        run_id: str,
        secret_name: str,
        value: str | bytes,
        *,
        ttl_seconds: int | None = None,
        max_access_count: int = 1,
    ) -> SecretLease:
        if (
            not isinstance(run_id, str)
            or not run_id.strip()
            or not isinstance(secret_name, str)
            or not secret_name.strip()
        ):
            raise ValueError("run_id and secret_name are required")
        ttl = self.default_ttl_seconds if ttl_seconds is None else ttl_seconds
        if (
            not isinstance(ttl, int)
            or isinstance(ttl, bool)
            or ttl <= 0
            or ttl > self.max_ttl_seconds
        ):
            raise ValueError("ttl_seconds is outside the configured limit")
        if (
            not isinstance(max_access_count, int)
            or isinstance(max_access_count, bool)
            or max_access_count <= 0
        ):
            raise ValueError("max_access_count must be positive")
        if not isinstance(value, (str, bytes)):
            raise TypeError("secret value must be str or bytes")
        secret_bytes = value.encode() if isinstance(value, str) else value
        if not secret_bytes:
            raise ValueError("secret value cannot be empty")

        token = secrets.token_urlsafe(32)
        lease_id = str(uuid.uuid4())
        expires_at = datetime.fromtimestamp(time.time() + ttl, UTC).isoformat()
        lease = SecretLease(
            lease_id=lease_id,
            run_id=run_id,
            secret_name=secret_name,
            access_token=token,
            expires_at=expires_at,
            max_access_count=max_access_count,
        )
        stored = _StoredLease(
            public=replace(lease, access_token=""),
            token_digest=hashlib.sha256(token.encode()).digest(),
            secret=bytearray(secret_bytes),
            expires_monotonic=time.monotonic() + ttl,
        )
        with self._lock:
            try:
                self._record("lease_issued", stored)
                self._leases[lease_id] = stored
            except Exception:
                self._wipe(stored)
                raise
        return lease

    def get(self, run_id: str, lease_id: str, access_token: str) -> bytes:
        with self._lock:
            return self._get(run_id, lease_id, access_token)

    def _get(self, run_id: str, lease_id: str, access_token: str) -> bytes:
        stored = self._leases.get(lease_id)
        if stored is None:
            self._record_failure("access_denied", run_id, lease_id, "unknown_lease")
            raise SecretAccessError("Secret lease is not available")
        if not isinstance(access_token, str):
            self._record("access_denied", stored, reason="invalid_capability")
            raise SecretAccessError("Secret lease is not available")
        token_digest = hashlib.sha256(access_token.encode()).digest()
        if not hmac.compare_digest(stored.token_digest, token_digest):
            self._record("access_denied", stored, reason="invalid_capability")
            raise SecretAccessError("Secret lease is not available")
        if stored.public.run_id != run_id:
            self._record("access_denied", stored, reason="run_scope_mismatch")
            raise SecretAccessError("Secret lease is not available")
        if stored.revoked or stored.compromised or time.monotonic() >= stored.expires_monotonic:
            if stored.revoked:
                reason = "revoked"
            elif stored.compromised:
                reason = "compromised"
            else:
                reason = "expired"
            self._wipe(stored)
            self._record("access_denied", stored, reason=reason)
            raise SecretAccessError(f"Secret lease is {reason}")
        if stored.access_count >= stored.public.max_access_count:
            self._record("access_denied", stored, reason="access_limit_exceeded")
            raise SecretAccessError("Secret lease access limit exceeded")
        stored.access_count += 1
        secret_copy = bytes(stored.secret)
        self._record("secret_accessed", stored)
        if stored.access_count >= stored.public.max_access_count:
            self._wipe(stored)
        return secret_copy

    def revoke(self, lease_id: str, *, run_id: str) -> None:
        with self._lock:
            stored = self._get_scoped_lease(lease_id, run_id)
            stored.revoked = True
            self._wipe(stored)
            self._record("lease_revoked", stored)

    def mark_compromised(self, lease_id: str, *, run_id: str) -> None:
        with self._lock:
            stored = self._get_scoped_lease(lease_id, run_id)
            stored.compromised = True
            self._wipe(stored)
            self._record("lease_compromised", stored)

    def is_valid(self, lease_id: str, *, run_id: str) -> bool:
        with self._lock:
            stored = self._leases.get(lease_id)
            if (
                stored is not None
                and time.monotonic() >= stored.expires_monotonic
            ):
                self._wipe(stored)
            return bool(
                stored is not None
                and stored.public.run_id == run_id
                and not stored.revoked
                and not stored.compromised
                and stored.access_count < stored.public.max_access_count
                and time.monotonic() < stored.expires_monotonic
            )

    def _get_scoped_lease(self, lease_id: str, run_id: str) -> _StoredLease:
        stored = self._leases.get(lease_id)
        if stored is None or stored.public.run_id != run_id:
            self._record_failure("lease_operation_denied", run_id, lease_id, "scope_mismatch")
            raise SecretAccessError("Secret lease is not available")
        return stored

    @staticmethod
    def _wipe(stored: _StoredLease) -> None:
        for index in range(len(stored.secret)):
            stored.secret[index] = 0

    def _record(
        self, event_type: str, stored: _StoredLease, *, reason: str | None = None
    ) -> None:
        event: dict[str, object] = {
            "event": event_type,
            "lease_id": stored.public.lease_id,
            "run_id": stored.public.run_id,
            "secret_name": stored.public.secret_name,
            "timestamp": datetime.now(UTC).isoformat(),
            "access_count": stored.access_count,
        }
        if reason is not None:
            event["reason"] = reason
        self._emit(event)

    def _record_failure(
        self, event_type: str, run_id: str, lease_id: str, reason: str
    ) -> None:
        self._emit(
            {
                "event": event_type,
                "lease_id": lease_id,
                "run_id": run_id,
                "reason": reason,
                "timestamp": datetime.now(UTC).isoformat(),
            }
        )

    def _emit(self, event: dict[str, object]) -> None:
        if self.audit_sink is not None:
            self.audit_sink(dict(event))
        self.audit_events.append(event)
