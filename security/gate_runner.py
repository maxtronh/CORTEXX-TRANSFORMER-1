"""Fail-closed request validation and policy decision recording."""

from __future__ import annotations

import hashlib
import json
import logging
import re
import urllib.error
import urllib.request
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from enum import StrEnum
from typing import Protocol
from urllib.parse import urlparse

logger = logging.getLogger(__name__)


class Decision(StrEnum):
    ALLOW = "ALLOW"
    DENY = "DENY"
    APPROVAL_REQUIRED = "APPROVAL_REQUIRED"


class Permission(StrEnum):
    NETWORK_OUTBOUND = "network_outbound"
    NETWORK_INBOUND = "network_inbound"
    PROCESS_EXECUTION = "process_execution"
    FILE_SYSTEM_WRITE = "file_system_write"
    FILE_SYSTEM_READ = "file_system_read"
    PRIVILEGED_OPERATION = "privileged_operation"
    SECRET_ACCESS = "secret_access"
    RESOURCE_MODIFICATION = "resource_modification"


@dataclass
class GateDecisionRequest:
    run_id: str
    user_id: str
    request_id: str
    repository: str
    commit_hash: str
    command: str
    arguments: list[str] = field(default_factory=list)
    requested_permissions: list[Permission] = field(default_factory=list)
    filesystem_access: list[str] = field(default_factory=list)
    network_access: str = "none"
    cpu_limit: int | None = None
    memory_limit: int | None = None
    time_limit: int | None = None
    policy_version: str = "v1"
    correlation_id: str = field(default_factory=lambda: str(uuid.uuid4()))


@dataclass
class GateDecisionResponse:
    decision: Decision
    run_id: str
    policy_version: str
    reasons: list[str]
    allowed_permissions: list[Permission]
    denied_permissions: list[Permission]
    execution_identity: str
    audit_log_entry: str
    approval_required_permissions: list[Permission] = field(default_factory=list)


class PolicyClient(Protocol):
    def evaluate(self, request: GateDecisionRequest) -> dict[str, list[str]]: ...


class OPAClient:
    """Small OPA Data API client; transport or response errors fail closed upstream."""

    def __init__(self, gateway_url: str, timeout: float = 2.0) -> None:
        parsed = urlparse(gateway_url)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("OPA gateway URL must be an absolute HTTP(S) URL")
        if timeout <= 0:
            raise ValueError("OPA timeout must be positive")
        self.endpoint = gateway_url.rstrip("/") + "/v1/data/cortexx/authz"
        self.timeout = timeout

    def evaluate(self, request: GateDecisionRequest) -> dict[str, list[str]]:
        body = json.dumps(
            {
                "input": {
                    "run_id": request.run_id,
                    "user_id": request.user_id,
                    "repository": request.repository,
                    "commit_hash": request.commit_hash,
                    "command": request.command,
                    "arguments": request.arguments,
                    "requested_permissions": [p.value for p in request.requested_permissions],
                    "filesystem_access": request.filesystem_access,
                    "network_access": request.network_access,
                }
            }
        ).encode()
        req = urllib.request.Request(
            self.endpoint,
            data=body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=self.timeout) as response:
            if response.status != 200:
                raise OSError(f"OPA returned HTTP {response.status}")
            payload = json.loads(response.read())
        result = payload.get("result")
        if not isinstance(result, dict):
            raise ValueError("OPA response is missing an object result")
        allowed = result.get("allowed", [])
        denied = result.get("denied", [])
        approval = result.get("approval_required", [])
        if not all(isinstance(items, list) and all(isinstance(v, str) for v in items)
                   for items in (allowed, denied, approval)):
            raise ValueError("OPA result permission lists are malformed")
        return {
            "allowed": allowed,
            "denied": denied,
            "approval_required": approval,
        }


class StaticPolicyClient:
    """Explicit local-only policy helper for unit tests and non-production demos."""

    def __init__(
        self,
        allowed: set[Permission] | None = None,
        approval_required: set[Permission] | None = None,
    ) -> None:
        self.allowed = allowed or set()
        self.approval_required = approval_required or set()

    def evaluate(self, request: GateDecisionRequest) -> dict[str, list[str]]:
        allowed = self.allowed.intersection(request.requested_permissions)
        approval = self.approval_required.intersection(request.requested_permissions)
        denied = set(request.requested_permissions).difference(allowed, approval)
        return {
            "allowed": sorted(p.value for p in allowed),
            "denied": sorted(p.value for p in denied),
            "approval_required": sorted(p.value for p in approval),
        }


class GateRunner:
    MAX_CPU_MS = 3_600_000
    MAX_MEMORY_MB = 64_000
    MAX_TIME_SECONDS = 3_600

    def __init__(
        self,
        opa_gateway_url: str = "http://localhost:8181",
        policy_version: str = "v1",
        *,
        policy_client: PolicyClient | None = None,
        audit_sink: Callable[[str], None] | None = None,
    ) -> None:
        self.policy_version = policy_version
        self.policy_client = policy_client or OPAClient(opa_gateway_url)
        self.audit_sink = audit_sink
        self.decision_history: list[GateDecisionResponse] = []

    def validate_request(self, request: GateDecisionRequest) -> GateDecisionResponse:
        reasons = self._validate_request(request)
        policy_result: dict[str, list[str]] = {"allowed": [], "denied": [], "approval_required": []}
        if not reasons:
            try:
                policy_result = self.policy_client.evaluate(request)
                if not isinstance(policy_result, dict) or any(
                    not isinstance(policy_result.get(key), list)
                    or any(not isinstance(value, str) for value in policy_result[key])
                    for key in ("allowed", "denied", "approval_required")
                ):
                    raise ValueError("policy response has an invalid shape")
            except Exception as exc:
                policy_result = {"allowed": [], "denied": [], "approval_required": []}
                reasons.append(f"POLICY_ENGINE_UNAVAILABLE:{type(exc).__name__}")
                logger.error("Gate policy evaluation failed closed: %s", type(exc).__name__)

        requested_permissions = (
            request.requested_permissions
            if isinstance(request.requested_permissions, list)
            else []
        )
        permissions = [
            permission for permission in requested_permissions
            if isinstance(permission, Permission)
        ]
        by_value = {permission.value: permission for permission in permissions}
        policy_allowed = set(policy_result["allowed"])
        policy_denied = set(policy_result["denied"])
        policy_approval = set(policy_result["approval_required"])
        unknown = (policy_allowed | policy_denied | policy_approval) - by_value.keys()
        conflicts = (
            (policy_allowed & policy_denied)
            | (policy_allowed & policy_approval)
            | (policy_denied & policy_approval)
        )
        if conflicts:
            reasons.append("POLICY_RESPONSE_CONTAINS_CONFLICTING_PERMISSIONS")
            policy_allowed.clear()
            policy_approval.clear()
            policy_denied = set(by_value)
        if unknown:
            reasons.append("POLICY_RESPONSE_CONTAINS_UNKNOWN_PERMISSIONS")
            policy_allowed.clear()
            policy_approval.clear()
            policy_denied = set(by_value)

        allowed = [p for p in permissions if p.value in policy_allowed]
        denied = [
            p for p in permissions
            if p.value in policy_denied or (
                p.value not in policy_allowed and p.value not in policy_approval
            )
        ]
        approval = [p for p in permissions if p.value in policy_approval]

        if reasons or denied:
            decision = Decision.DENY
            if not reasons:
                reasons.extend(f"PERMISSION_DENIED:{p.value}" for p in denied)
        elif approval or self._is_privileged_operation(request):
            decision = Decision.APPROVAL_REQUIRED
            if not approval:
                approval = [Permission.PRIVILEGED_OPERATION]
            reasons.append("PRIVILEGED_OPERATION_REQUIRES_APPROVAL")
        else:
            decision = Decision.ALLOW

        audit_entry = self._build_audit_log(request, decision, reasons, allowed, denied)
        if self.audit_sink is not None:
            try:
                self.audit_sink(audit_entry)
            except Exception as exc:
                decision = Decision.DENY
                reasons.append(f"AUDIT_SINK_FAILED:{type(exc).__name__}")
                denied = list(dict.fromkeys([*denied, *allowed]))
                allowed = []
                approval = []
                audit_entry = self._build_audit_log(request, decision, reasons, allowed, denied)
                logger.exception("Audit sink failed; denying execution")

        response = GateDecisionResponse(
            decision=decision,
            run_id=request.run_id,
            policy_version=self.policy_version,
            reasons=reasons,
            allowed_permissions=allowed,
            denied_permissions=denied,
            execution_identity=f"{request.user_id}:{request.request_id}",
            audit_log_entry=audit_entry,
            approval_required_permissions=approval,
        )
        self.decision_history.append(response)
        return response

    def _validate_request(self, request: GateDecisionRequest) -> list[str]:
        reasons: list[str] = []
        if not isinstance(request.run_id, str) or not request.run_id.strip():
            reasons.append("MISSING_RUN_ID")
        if (
            not isinstance(request.user_id, str)
            or not request.user_id.strip()
            or not isinstance(request.request_id, str)
            or not request.request_id.strip()
        ):
            reasons.append("MISSING_EXECUTION_IDENTITY")
        if not isinstance(request.correlation_id, str) or not request.correlation_id.strip():
            reasons.append("MISSING_CORRELATION_ID")
        if not self._validate_repository(request.repository):
            reasons.append("UNKNOWN_REPOSITORY")
        if not isinstance(request.commit_hash, str) or not re.fullmatch(
            r"(?:[a-fA-F0-9]{40}|[a-fA-F0-9]{64})", request.commit_hash
        ):
            reasons.append("INVALID_COMMIT_HASH")
        if not request.requested_permissions:
            reasons.append("NO_PERMISSIONS_REQUESTED")
        elif any(
            not isinstance(permission, Permission)
            for permission in request.requested_permissions
        ):
            reasons.append("INVALID_PERMISSION")
        if not isinstance(request.network_access, str) or request.network_access not in {
            "none", "limited", "full"
        }:
            reasons.append("INVALID_NETWORK_ACCESS")
        for value, maximum, name in (
            (request.cpu_limit, self.MAX_CPU_MS, "CPU_LIMIT"),
            (request.memory_limit, self.MAX_MEMORY_MB, "MEMORY_LIMIT"),
            (request.time_limit, self.MAX_TIME_SECONDS, "TIME_LIMIT"),
        ):
            if value is not None and (
                not isinstance(value, int)
                or isinstance(value, bool)
                or value <= 0
                or value > maximum
            ):
                reasons.append(f"{name}_OUT_OF_RANGE")
        if not isinstance(request.arguments, list) or not self._validate_command(
            request.command, request.arguments
        ):
            reasons.append("INVALID_COMMAND_FORMAT")
        if not isinstance(request.filesystem_access, list) or any(
            not isinstance(path, str) or not path or "\x00" in path
            for path in request.filesystem_access
        ):
            reasons.append("INVALID_FILESYSTEM_ACCESS")
        return reasons

    @staticmethod
    def _validate_repository(repository: str) -> bool:
        if not isinstance(repository, str):
            return False
        if re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repository):
            return True
        parsed = urlparse(repository)
        return (
            parsed.scheme == "https"
            and parsed.hostname == "github.com"
            and re.fullmatch(r"/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/?", parsed.path) is not None
            and not parsed.query
            and not parsed.fragment
            and parsed.username is None
        )

    @staticmethod
    def _validate_command(command: str, arguments: list[str]) -> bool:
        if (
            not isinstance(command, str)
            or not command
            or len(command) > 1024
            or any(ord(char) < 32 for char in command)
        ):
            return False
        return all(
            isinstance(arg, str) and len(arg) <= 8192 and "\x00" not in arg
            for arg in arguments
        )

    @staticmethod
    def _is_privileged_operation(request: GateDecisionRequest) -> bool:
        tokens = [request.command, *request.arguments]
        privileged = {
            "sudo", "su", "chmod", "chown", "passwd", "systemctl", "service",
            "mount", "umount", "iptables", "useradd", "userdel",
        }
        if any(token.lower().split("/")[-1] in privileged for token in tokens):
            return True
        return any(
            path.replace("\\", "/").startswith(("/etc/", "/root/", "/boot/", "/dev/"))
            or re.match(
                r"^[A-Za-z]:/(?:Windows|Program Files)(?:/|$)",
                path.replace("\\", "/"),
                re.I,
            )
            for path in request.filesystem_access
        )

    def _build_audit_log(
        self,
        request: GateDecisionRequest,
        decision: Decision,
        reasons: list[str],
        allowed: list[Permission],
        denied: list[Permission],
    ) -> str:
        command_fingerprint = hashlib.sha256(
            json.dumps([request.command, request.arguments], separators=(",", ":")).encode()
        ).hexdigest()
        log_data = {
            "run_id": request.run_id,
            "user_id": request.user_id,
            "request_id": request.request_id,
            "repository": request.repository,
            "commit_hash": request.commit_hash,
            "command_sha256": command_fingerprint,
            "decision": decision.value,
            "reasons": reasons,
            "allowed_permissions": [p.value for p in allowed],
            "denied_permissions": [p.value for p in denied],
            "policy_version": self.policy_version,
            "correlation_id": request.correlation_id,
            "timestamp": datetime.now(UTC).isoformat(),
        }
        return json.dumps(log_data, sort_keys=True)
