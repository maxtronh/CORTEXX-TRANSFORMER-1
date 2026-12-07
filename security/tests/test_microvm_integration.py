import hashlib

import pytest

import demo_pipeline
from demo_pipeline import run_demo
from gate_runner import Permission, StaticPolicyClient
from microvm_runtime import FakeMicroVMAdapter, MicroVMResult, MicroVMStatus


def test_offline_demo_shows_allow_deny_and_explicit_security_limits():
    result = run_demo()

    assert result["allow_decision"] == "ALLOW"
    assert result["deny_decision"] == "DENY"
    assert result["demo_process_status"] == "completed"
    assert result["demo_process_exit_code"] == 0
    assert result["demo_process_output"].strip() == "offline demo"
    assert result["fake_runtime_isolation"] == "none-host-process"
    assert result["secret_access_authorized"] is True
    assert result["secret_access_succeeded"] is True
    assert result["secret_access_audit_events"] == 2
    assert result["event_audit_report"]["observation_only"] is True
    assert result["event_audit_report"]["processed_count"] == 2
    assert result["event_audit_report"]["run_id"] == "offline-demo"
    assert result["mutation_candidates"] == 1
    assert result["simulated_fault_triggered"] is True
    assert result["code_index_files"] == 1
    assert result["code_index_symbols"] == 3
    assert result["code_index_references"] == 1
    assert result["provenance_digest"] == hashlib.sha256(
        result["demo_process_output"].encode("utf-8")
    ).hexdigest()
    assert result["provenance_artifact_digest_matches"] is True
    assert result["unsigned_provenance_valid"] is False
    assert result["gate_audit_entries"] == 2
    assert "never-print-this" not in repr(result)


def test_secret_access_denial_stops_before_broker_or_runtime(monkeypatch):
    class ProcessOnlyPolicy(StaticPolicyClient):
        def __init__(self, **_kwargs):
            super().__init__(allowed={Permission.PROCESS_EXECUTION})

    def unexpected_component(*_args, **_kwargs):
        pytest.fail("denied requests must not reach secret access or runtime components")

    monkeypatch.setattr(demo_pipeline, "StaticPolicyClient", ProcessOnlyPolicy)
    monkeypatch.setattr(demo_pipeline, "SecretsBroker", unexpected_component)
    monkeypatch.setattr(demo_pipeline, "FakeMicroVMAdapter", unexpected_component)

    with pytest.raises(RuntimeError, match="execution denied"):
        run_demo()


def test_failed_runtime_result_is_propagated(monkeypatch):
    class FailedRuntime(FakeMicroVMAdapter):
        def execute(self, vm_id, workload, cwd=""):
            return MicroVMResult(
                vm_id=vm_id,
                status=MicroVMStatus.FAILED,
                exit_code=1,
                output="",
                errors="workload failed",
                runtime_duration=0.01,
                resource_usage={"isolation": self.ISOLATION_LEVEL},
            )

    monkeypatch.setattr(demo_pipeline, "FakeMicroVMAdapter", FailedRuntime)

    with pytest.raises(RuntimeError, match="process failed with status failed"):
        run_demo()


def test_provenance_hashes_raw_stdout_bytes(monkeypatch):
    def binary_output(self, vm_id, workload, cwd=""):
        return MicroVMResult(
            vm_id=vm_id,
            status=MicroVMStatus.COMPLETED,
            exit_code=0,
            output="\ufffd",
            errors="",
            runtime_duration=0.01,
            resource_usage={"isolation": self.ISOLATION_LEVEL},
            output_bytes=b"\xff",
        )

    monkeypatch.setattr(FakeMicroVMAdapter, "execute", binary_output)

    result = run_demo()

    assert result["demo_process_output"] == "\ufffd"
    assert result["provenance_digest"] == hashlib.sha256(b"\xff").hexdigest()
    assert result["provenance_artifact_digest_matches"] is True
