"""Cline handoff demo using the repository's fail-closed GateRunner implementation."""

from __future__ import annotations

from gate_runner import (
    Decision,
    GateDecisionRequest,
    GateDecisionResponse,
    GateRunner,
    Permission,
    StaticPolicyClient,
)

__all__ = [
    "Decision",
    "GateDecisionRequest",
    "GateDecisionResponse",
    "GateRunner",
    "Permission",
    "run_demo_scenarios",
]


def run_demo_scenarios() -> dict[str, GateDecisionResponse]:
    """Evaluate the three Cline demo cases locally without executing commands."""
    allow_runner = GateRunner(
        policy_client=StaticPolicyClient(allowed={Permission.PROCESS_EXECUTION})
    )
    deny_runner = GateRunner(
        policy_client=StaticPolicyClient(allowed={Permission.PROCESS_EXECUTION})
    )
    network_runner = GateRunner(policy_client=StaticPolicyClient())

    return {
        "approved_process_execution": allow_runner.validate_request(
            _request(
                run_id="run-demo-001",
                request_id="request-demo-001",
                command="python",
                arguments=["--version"],
                requested_permissions=[Permission.PROCESS_EXECUTION],
                network_access="none",
                correlation_id="demo-allow-001",
            )
        ),
        "denied_privileged_operation": deny_runner.validate_request(
            _request(
                run_id="run-demo-002",
                request_id="request-demo-002",
                command="sudo rm -rf /tmp/test",
                arguments=[],
                requested_permissions=[
                    Permission.PROCESS_EXECUTION,
                    Permission.PRIVILEGED_OPERATION,
                ],
                network_access="none",
                correlation_id="demo-deny-002",
            )
        ),
        "denied_outbound_network": network_runner.validate_request(
            _request(
                run_id="run-demo-003",
                request_id="request-demo-003",
                command="python",
                arguments=["fetch_remote_data.py"],
                requested_permissions=[Permission.NETWORK_OUTBOUND],
                network_access="full",
                correlation_id="demo-deny-003",
            )
        ),
    }


def _request(
    *,
    run_id: str,
    request_id: str,
    command: str,
    arguments: list[str],
    requested_permissions: list[Permission],
    network_access: str,
    correlation_id: str,
) -> GateDecisionRequest:
    return GateDecisionRequest(
        run_id=run_id,
        user_id="demo-user",
        request_id=request_id,
        repository="yugwardhan/wildfire-intelligence",
        commit_hash="a" * 40,
        command=command,
        arguments=arguments,
        requested_permissions=requested_permissions,
        filesystem_access=["data/*.csv"],
        network_access=network_access,
        correlation_id=correlation_id,
    )


def main() -> None:
    for scenario, response in run_demo_scenarios().items():
        print(f"{scenario}: {response.decision.value}")
        if response.reasons:
            print(f"  reasons: {', '.join(response.reasons)}")


if __name__ == "__main__":
    main()
