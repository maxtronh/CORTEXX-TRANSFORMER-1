import json

import pytest

from gate_runner import (
    Decision,
    GateDecisionRequest,
    GateRunner,
    Permission,
    StaticPolicyClient,
)


def request(**changes):
    values = {
        "run_id": "run-1",
        "user_id": "user-1",
        "request_id": "request-1",
        "repository": "maxtronh/CORTEXX-TRANSFORMER-1",
        "commit_hash": "a" * 40,
        "command": "python",
        "arguments": ["-c", "print('safe demo')"],
        "requested_permissions": [Permission.PROCESS_EXECUTION],
        "filesystem_access": ["workspace"],
        "network_access": "none",
    }
    values.update(changes)
    return GateDecisionRequest(**values)


def test_allowed_request_writes_auditable_entry():
    emitted = []
    gate = GateRunner(
        policy_client=StaticPolicyClient(allowed={Permission.PROCESS_EXECUTION}),
        audit_sink=emitted.append,
    )

    response = gate.validate_request(request())

    assert response.decision is Decision.ALLOW
    assert json.loads(emitted[0])["command_sha256"]
    assert len(gate.decision_history) == 1


def test_policy_outage_fails_closed():
    class BrokenPolicy:
        def evaluate(self, _request):
            raise OSError("OPA unavailable")

    response = GateRunner(policy_client=BrokenPolicy()).validate_request(request())

    assert response.decision is Decision.DENY
    assert any(reason.startswith("POLICY_ENGINE_UNAVAILABLE") for reason in response.reasons)


def test_privileged_operation_requires_real_policy_approval():
    gate = GateRunner(
        policy_client=StaticPolicyClient(allowed={Permission.PROCESS_EXECUTION})
    )
    response = gate.validate_request(request(command="sudo"))

    assert response.decision is Decision.APPROVAL_REQUIRED
    assert "PRIVILEGED_OPERATION_REQUIRES_APPROVAL" in response.reasons


def test_invalid_resource_limit_prevents_policy_evaluation():
    class MustNotRun:
        def evaluate(self, _request):
            pytest.fail("invalid requests must not reach policy evaluation")

    response = GateRunner(policy_client=MustNotRun()).validate_request(request(cpu_limit=0))

    assert response.decision is Decision.DENY
    assert "CPU_LIMIT_OUT_OF_RANGE" in response.reasons


def test_audit_sink_failure_denies_request():
    def broken_sink(_entry):
        raise OSError("audit storage unavailable")

    response = GateRunner(
        policy_client=StaticPolicyClient(allowed={Permission.PROCESS_EXECUTION}),
        audit_sink=broken_sink,
    ).validate_request(request())

    assert response.decision is Decision.DENY
    assert any(reason.startswith("AUDIT_SINK_FAILED") for reason in response.reasons)
