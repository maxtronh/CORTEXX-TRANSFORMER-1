import json

from cline_gate_runner import Decision, run_demo_scenarios


def test_cline_demo_scenarios_use_expected_decisions_and_audit_entries():
    responses = run_demo_scenarios()

    assert responses["approved_process_execution"].decision is Decision.ALLOW
    assert responses["denied_privileged_operation"].decision is Decision.DENY
    assert responses["denied_outbound_network"].decision is Decision.DENY

    for response in responses.values():
        audit = json.loads(response.audit_log_entry)
        assert audit["decision"] == response.decision.value
        assert audit["correlation_id"]
