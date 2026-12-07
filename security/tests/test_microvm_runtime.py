import sys

import pytest

from microvm_runtime import (
    FakeMicroVMAdapter,
    FirecrackerAdapter,
    MicroVMConfig,
    MicroVMStatus,
)


def config(workspace, **changes):
    values = {
        "vm_id": "test-vm",
        "cpu_limit_ms": 1000,
        "memory_limit_mb": 128,
        "workspace_dir": str(workspace),
        "network_policy": "none",
        "timeout_seconds": 5,
    }
    values.update(changes)
    return MicroVMConfig(**values)


def test_fake_adapter_runs_only_a_host_process_and_marks_no_isolation(tmp_path):
    adapter = FakeMicroVMAdapter()
    vm_id = adapter.create_vm(config(tmp_path))

    result = adapter.execute(vm_id, [sys.executable, "-c", "print('offline')"])

    assert result.status is MicroVMStatus.COMPLETED
    assert result.output.strip() == "offline"
    assert result.resource_usage["isolation"] == "none-host-process"
    assert result.resource_usage["memory_limit_enforced"] is False


def test_fake_adapter_preserves_raw_stdout_bytes(tmp_path):
    adapter = FakeMicroVMAdapter()
    vm_id = adapter.create_vm(config(tmp_path))

    result = adapter.execute(
        vm_id,
        [sys.executable, "-c", "import sys; sys.stdout.buffer.write(b'\\xff')"],
    )

    assert result.output == "\ufffd"
    assert result.output_bytes == b"\xff"


def test_fake_adapter_rejects_working_directory_outside_workspace(tmp_path):
    adapter = FakeMicroVMAdapter()
    vm_id = adapter.create_vm(config(tmp_path))

    with pytest.raises(ValueError, match="inside the configured workspace"):
        adapter.execute(vm_id, [sys.executable, "-c", "pass"], cwd="..")


def test_fake_adapter_enforces_timeout(tmp_path):
    adapter = FakeMicroVMAdapter()
    vm_id = adapter.create_vm(config(tmp_path, timeout_seconds=1))

    result = adapter.execute(vm_id, [sys.executable, "-c", "import time; time.sleep(5)"])

    assert result.status is MicroVMStatus.TIMEOUT


def test_fake_adapter_refuses_to_claim_firecracker(tmp_path):
    adapter = FakeMicroVMAdapter()

    with pytest.raises(ValueError, match="cannot claim Firecracker"):
        adapter.create_vm(config(tmp_path, firecracker=True))


def test_firecracker_adapter_fails_closed_without_production_backend(tmp_path):
    adapter = FirecrackerAdapter()

    with pytest.raises(RuntimeError, match="No host fallback"):
        adapter.create_vm(config(tmp_path, firecracker=True))
