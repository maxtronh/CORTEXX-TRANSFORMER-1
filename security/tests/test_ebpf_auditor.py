import pytest

from ebpf_auditor import AuditorStatus, EBPFEventAuditor, EBPFUnavailableError


def test_observation_redacts_known_and_named_secrets():
    auditor = EBPFEventAuditor(secret_values=("known-secret",))
    auditor.start("run-1")

    event = auditor.record(
        1,
        "process_start",
        {
            "args": "token=known-secret",
            "API_TOKEN": "another-secret",
            "authorization": "Bearer known-secret",
        },
        timestamp=1.0,
    )

    assert "known-secret" not in repr(event.details)
    assert event.details["API_TOKEN"] == "[REDACTED]"
    assert event.details["authorization"] == "[REDACTED]"
    assert auditor.report()["observation_only"] is True
    assert auditor.report()["kernel_ebpf_implemented"] is False


def test_sequence_and_drop_counters_degrade_health():
    auditor = EBPFEventAuditor(
        max_timestamp_gap_seconds=10,
        degraded_drop_rate=0.1,
        failed_drop_rate=0.75,
    )
    auditor.start("run-1")
    auditor.record(1, "process_start", timestamp=1.0)
    auditor.record(3, "file_write", timestamp=2.0, dropped_since_previous=1)

    report = auditor.report()
    assert report["lost_count"] == 1
    assert report["dropped_count"] == 1
    assert report["status"] == AuditorStatus.DEGRADED.value


def test_source_failure_marks_health_failed():
    auditor = EBPFEventAuditor()
    auditor.start("run-1")
    auditor.mark_source_failed()

    assert auditor.report()["status"] == AuditorStatus.FAILED.value


def test_auditor_does_not_claim_to_load_a_kernel_probe():
    auditor = EBPFEventAuditor()

    with pytest.raises(EBPFUnavailableError, match="No kernel eBPF probe"):
        auditor.require_kernel_probe()
