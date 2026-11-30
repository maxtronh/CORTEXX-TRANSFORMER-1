"""Development process runner and an explicit Firecracker backend contract.

The fake adapter executes on the host and is never a security boundary.
"""

from __future__ import annotations

import abc
import os
import shlex
import shutil
import subprocess
import sys
import time
import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path
from typing import Any, Protocol


class MicroVMStatus(StrEnum):
    PENDING = "pending"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    TIMEOUT = "timeout"
    TERMINATED = "terminated"


@dataclass(frozen=True)
class MicroVMConfig:
    vm_id: str | None
    cpu_limit_ms: int
    memory_limit_mb: int
    workspace_dir: str
    network_policy: str
    timeout_seconds: int
    firecracker: bool = False

    def __post_init__(self) -> None:
        if self.cpu_limit_ms <= 0 or self.memory_limit_mb <= 0 or self.timeout_seconds <= 0:
            raise ValueError("CPU, memory, and timeout limits must be positive")
        if self.network_policy not in {"none", "limited", "full"}:
            raise ValueError("network_policy must be none, limited, or full")
        if not Path(self.workspace_dir).is_absolute():
            raise ValueError("workspace_dir must be an absolute path")
        if self.vm_id is not None and not self.vm_id.strip():
            raise ValueError("vm_id cannot be empty")


@dataclass
class MicroVMResult:
    vm_id: str
    status: MicroVMStatus
    exit_code: int | None
    output: str
    errors: str
    runtime_duration: float
    resource_usage: dict[str, Any]
    attestation: dict[str, Any] | None = None
    output_bytes: bytes | None = None


class MicroVMRuntime(abc.ABC):
    @abc.abstractmethod
    def create_vm(self, config: MicroVMConfig) -> str: ...

    @abc.abstractmethod
    def execute(
        self, vm_id: str, workload: str | Sequence[str], cwd: str = ""
    ) -> MicroVMResult: ...

    @abc.abstractmethod
    def terminate(self, vm_id: str) -> None: ...

    @abc.abstractmethod
    def get_status(self, vm_id: str) -> MicroVMStatus: ...


class FirecrackerBackend(Protocol):
    """Contract for an audited Firecracker+jailer+guest-agent implementation."""

    def create(self, config: MicroVMConfig, vm_id: str) -> None: ...

    def execute(
        self, vm_id: str, argv: Sequence[str], timeout_seconds: int, cwd: str
    ) -> MicroVMResult: ...

    def terminate(self, vm_id: str) -> None: ...

    def status(self, vm_id: str) -> MicroVMStatus: ...


def detect_linux_kvm() -> bool:
    return sys.platform.startswith("linux") and Path("/dev/kvm").is_char_device()


class FirecrackerAdapter(MicroVMRuntime):
    """Fail-closed adapter that requires a separately supplied production backend."""

    def __init__(self, backend: FirecrackerBackend | None = None) -> None:
        self._backend = backend
        self._configs: dict[str, MicroVMConfig] = {}

    @property
    def available(self) -> bool:
        return (
            self._backend is not None
            and detect_linux_kvm()
            and shutil.which("firecracker") is not None
            and shutil.which("jailer") is not None
        )

    def _require_backend(self) -> FirecrackerBackend:
        if not self.available:
            raise RuntimeError(
                "Firecracker execution is unavailable: provide a configured, audited "
                "Firecracker+jailer+guest-agent backend on Linux/KVM. No host fallback is used."
            )
        assert self._backend is not None
        return self._backend

    def create_vm(self, config: MicroVMConfig) -> str:
        if not config.firecracker:
            raise ValueError("FirecrackerAdapter requires firecracker=True")
        vm_id = config.vm_id or f"firecracker-{uuid.uuid4().hex}"
        self._require_backend().create(config, vm_id)
        self._configs[vm_id] = config
        return vm_id

    def execute(
        self, vm_id: str, workload: str | Sequence[str], cwd: str = ""
    ) -> MicroVMResult:
        argv = _normalize_argv(workload)
        config = self._get_config(vm_id)
        result = self._require_backend().execute(vm_id, argv, config.timeout_seconds, cwd)
        return result

    def terminate(self, vm_id: str) -> None:
        self._require_backend().terminate(vm_id)

    def get_status(self, vm_id: str) -> MicroVMStatus:
        self._get_config(vm_id)
        return self._require_backend().status(vm_id)

    def _get_config(self, vm_id: str) -> MicroVMConfig:
        try:
            return self._configs[vm_id]
        except KeyError as exc:
            raise ValueError(f"VM {vm_id} not found") from exc


class FakeMicroVMAdapter(MicroVMRuntime):
    """Runs a child process on the host for development; provides no isolation."""

    ISOLATION_LEVEL = "none-host-process"

    def __init__(self) -> None:
        self._instances: dict[str, dict[str, Any]] = {}

    def create_vm(self, config: MicroVMConfig) -> str:
        if config.firecracker:
            raise ValueError("FakeMicroVMAdapter cannot claim Firecracker isolation")
        workspace = Path(config.workspace_dir).resolve(strict=True)
        if not workspace.is_dir():
            raise ValueError("workspace_dir must be an existing directory")
        vm_id = config.vm_id or f"fake-{uuid.uuid4().hex}"
        if vm_id in self._instances:
            raise ValueError(f"VM {vm_id} already exists")
        self._instances[vm_id] = {
            "config": config,
            "workspace": workspace,
            "status": MicroVMStatus.PENDING,
        }
        return vm_id

    def execute(
        self, vm_id: str, workload: str | Sequence[str], cwd: str = ""
    ) -> MicroVMResult:
        instance = self._get_instance(vm_id)
        config: MicroVMConfig = instance["config"]
        argv = _normalize_argv(workload)
        working_directory = _resolve_workspace_path(instance["workspace"], cwd)
        instance["status"] = MicroVMStatus.RUNNING
        start = time.monotonic()
        try:
            environment = {
                key: value
                for key in ("PATH", "SYSTEMROOT", "WINDIR", "TEMP", "TMP")
                if (value := os.environ.get(key)) is not None
            }
            process = subprocess.Popen(
                argv,
                cwd=working_directory,
                env=environment,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                shell=False,
            )
            try:
                stdout, stderr = process.communicate(timeout=config.timeout_seconds)
            except subprocess.TimeoutExpired:
                process.kill()
                stdout, stderr = process.communicate()
                duration = time.monotonic() - start
                instance["status"] = MicroVMStatus.TIMEOUT
                return self._result(
                    vm_id, MicroVMStatus.TIMEOUT, -1, stdout, stderr, duration, config
                )
            status = MicroVMStatus.COMPLETED if process.returncode == 0 else MicroVMStatus.FAILED
            instance["status"] = status
            return self._result(
                vm_id, status, process.returncode, stdout, stderr, time.monotonic() - start, config
            )
        except OSError as exc:
            instance["status"] = MicroVMStatus.FAILED
            return self._result(
                vm_id, MicroVMStatus.FAILED, -1, b"", str(exc).encode(),
                time.monotonic() - start, config,
            )

    def terminate(self, vm_id: str) -> None:
        instance = self._get_instance(vm_id)
        instance["status"] = MicroVMStatus.TERMINATED

    def get_status(self, vm_id: str) -> MicroVMStatus:
        return self._get_instance(vm_id)["status"]

    def _get_instance(self, vm_id: str) -> dict[str, Any]:
        try:
            return self._instances[vm_id]
        except KeyError as exc:
            raise ValueError(f"VM {vm_id} not found") from exc

    def _result(
        self,
        vm_id: str,
        status: MicroVMStatus,
        exit_code: int,
        stdout: bytes,
        stderr: bytes,
        duration: float,
        config: MicroVMConfig,
    ) -> MicroVMResult:
        return MicroVMResult(
            vm_id=vm_id,
            status=status,
            exit_code=exit_code,
            output=stdout.decode("utf-8", errors="replace"),
            errors=stderr.decode("utf-8", errors="replace"),
            runtime_duration=duration,
            resource_usage={
                "isolation": self.ISOLATION_LEVEL,
                "cpu_limit_enforced": False,
                "memory_limit_enforced": False,
                "network_policy_enforced": False,
                "requested_cpu_limit_ms": config.cpu_limit_ms,
                "requested_memory_limit_mb": config.memory_limit_mb,
            },
            output_bytes=stdout,
        )


def _normalize_argv(workload: str | Sequence[str]) -> list[str]:
    if isinstance(workload, str):
        argv = shlex.split(workload, posix=os.name != "nt")
    else:
        argv = list(workload)
    if not argv or any(not isinstance(arg, str) or "\x00" in arg for arg in argv):
        raise ValueError("workload must be a non-empty argument vector without NUL bytes")
    return argv


def _resolve_workspace_path(workspace: Path, cwd: str) -> Path:
    candidate = (workspace / cwd).resolve(strict=True) if cwd else workspace
    try:
        candidate.relative_to(workspace)
    except ValueError as exc:
        raise ValueError("cwd must remain inside the configured workspace") from exc
    if not candidate.is_dir():
        raise ValueError("cwd must be a directory")
    return candidate
