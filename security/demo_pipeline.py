"""Offline demonstration of an allow/deny gate and defensive telemetry path."""

from __future__ import annotations

import hashlib
import json
import sys
import tempfile
from pathlib import Path

from code_intelligence.scip_graph import PythonSourceIndexer
from ebpf_auditor import EBPFEventAuditor
from gate_runner import Decision, GateDecisionRequest, GateRunner, Permission, StaticPolicyClient
from microvm_runtime import FakeMicroVMAdapter, MicroVMConfig, MicroVMResult, MicroVMStatus
from secrets_broker import SecretsBroker
from supply_chain.slsa_provenance import BuildInputs, SLSAProvenanceGenerator
from verification.mutation_chaos import ChaosFaultInjector, MutationHarness


def run_demo() -> dict[str, object]:
    secret_value = "never-print-this"
    cpu_limit_ms = 1000
    memory_limit_mb = 128
    timeout_seconds = 5
    audit_entries: list[str] = []
    gate = GateRunner(
        policy_client=StaticPolicyClient(
            allowed={Permission.PROCESS_EXECUTION, Permission.SECRET_ACCESS}
        ),
        audit_sink=audit_entries.append,
    )
    request = GateDecisionRequest(
        run_id="offline-demo",
        user_id="demo-user",
        request_id="demo-request",
        repository="example/cortexx-demo",
        commit_hash="a" * 40,
        command=sys.executable,
        arguments=["-c", "print('offline demo')"],
        requested_permissions=[Permission.PROCESS_EXECUTION, Permission.SECRET_ACCESS],
        filesystem_access=["workspace"],
        network_access="none",
        cpu_limit=cpu_limit_ms,
        memory_limit=memory_limit_mb,
        time_limit=timeout_seconds,
    )
    allowed = gate.validate_request(request)
    denied = gate.validate_request(
        GateDecisionRequest(
            **{
                **request.__dict__,
                "run_id": "denied-demo",
                "requested_permissions": [Permission.NETWORK_OUTBOUND],
            }
        )
    )
    if allowed.decision is not Decision.ALLOW:
        raise RuntimeError(f"Offline demo execution denied: {', '.join(allowed.reasons)}")

    broker = SecretsBroker(default_ttl_seconds=30)
    lease = broker.issue(request.run_id, "DEMO_TOKEN", secret_value)
    retrieved_secret = broker.get(request.run_id, lease.lease_id, lease.access_token)

    auditor = EBPFEventAuditor(secret_values=(secret_value,))
    auditor.start(request.run_id)
    mutation_source = "def is_positive(value):\n    return value > 0\n"
    mutation_candidates = MutationHarness().generate_mutations(mutation_source)
    fault_injector = ChaosFaultInjector({"demo.dependency.timeout"})
    simulated_fault_triggered = fault_injector.trigger("demo.dependency.timeout")
    process_result: MicroVMResult | None = None
    try:
        with tempfile.TemporaryDirectory(prefix="cortexx-demo-") as directory:
            index_sample = Path(directory, "index_sample.py")
            index_sample.write_text(
                "def entrypoint():\n"
                "    return helper()\n"
                "\n"
                "def helper():\n"
                "    return 1\n",
                encoding="utf-8",
            )
            code_index = PythonSourceIndexer().index(directory)
            runtime = FakeMicroVMAdapter()
            vm_id = runtime.create_vm(
                MicroVMConfig(
                    vm_id=f"{request.run_id}-vm",
                    cpu_limit_ms=cpu_limit_ms,
                    memory_limit_mb=memory_limit_mb,
                    workspace_dir=str(Path(directory).resolve()),
                    network_policy=request.network_access,
                    timeout_seconds=timeout_seconds,
                )
            )
            try:
                auditor.record(
                    1,
                    "process_start",
                    {"command": request.command, "runtime": runtime.ISOLATION_LEVEL},
                )
                process_result = runtime.execute(
                    vm_id, [request.command, *request.arguments]
                )
            finally:
                runtime.terminate(vm_id)
                auditor.record(2, "process_terminate", {"vm_id": vm_id})
    finally:
        auditor.stop()

    if process_result is None:
        raise RuntimeError("Offline demo process did not produce a result")
    if process_result.status is not MicroVMStatus.COMPLETED or process_result.exit_code != 0:
        raise RuntimeError(
            f"Offline demo process failed with status {process_result.status.value}"
        )
    if process_result.output_bytes is None:
        raise RuntimeError(
            "Offline demo runtime did not provide raw stdout bytes; "
            "cannot generate accurate provenance"
        )

    artifact_bytes = process_result.output_bytes
    artifact_digest = hashlib.sha256(artifact_bytes).hexdigest()
    provenance_generator = SLSAProvenanceGenerator("offline-demo-builder")
    provenance = provenance_generator.generate_provenance(
        BuildInputs(
            source_revision=request.commit_hash,
            source_url=f"https://github.com/{request.repository}",
            build_command=json.dumps([request.command, *request.arguments]),
            environment_variables={"CI": "true"},
            build_tool="python",
            extra_metadata={"run_id": request.run_id, "correlation_id": request.correlation_id},
        ),
        artifact_bytes,
        artifact_uri=f"demo:{request.run_id}/stdout",
    )
    unsigned_verification = provenance_generator.verify_provenance(
        provenance, "", artifact_bytes=artifact_bytes
    )
    return {
        "allow_decision": allowed.decision.value,
        "deny_decision": denied.decision.value,
        "demo_process_status": process_result.status.value,
        "demo_process_exit_code": process_result.exit_code,
        "demo_process_output": process_result.output,
        "fake_runtime_isolation": process_result.resource_usage["isolation"],
        "secret_access_authorized": Permission.SECRET_ACCESS in allowed.allowed_permissions,
        "secret_access_succeeded": retrieved_secret == secret_value.encode("utf-8"),
        "secret_access_audit_events": len(broker.audit_events),
        "event_audit_report": auditor.report(),
        "provenance_digest": artifact_digest,
        "provenance_artifact_digest_matches": (
            "artifact_digest_matches" in unsigned_verification["checks"]
        ),
        "unsigned_provenance_valid": unsigned_verification["valid"],
        "unsigned_provenance_errors": unsigned_verification["errors"],
        "mutation_candidates": len(mutation_candidates),
        "simulated_fault_triggered": simulated_fault_triggered,
        "code_index_files": code_index.files_indexed,
        "code_index_symbols": len(code_index.symbols),
        "code_index_references": len(code_index.references),
        "gate_audit_entries": len(audit_entries),
    }


if __name__ == "__main__":
    print(json.dumps(run_demo(), indent=2, sort_keys=True))
