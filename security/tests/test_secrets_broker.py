import time

import pytest

from secrets_broker import SecretAccessError, SecretsBroker


def test_secret_is_scoped_and_access_count_is_enforced():
    broker = SecretsBroker(default_ttl_seconds=30)
    lease = broker.issue("run-a", "API_TOKEN", "do-not-log", max_access_count=1)

    assert broker.get("run-a", lease.lease_id, lease.access_token) == b"do-not-log"
    assert not broker.is_valid(lease.lease_id, run_id="run-a")
    with pytest.raises(SecretAccessError, match="access limit"):
        broker.get("run-a", lease.lease_id, lease.access_token)
    with pytest.raises(SecretAccessError):
        broker.get("run-b", lease.lease_id, lease.access_token)


def test_secret_expires():
    broker = SecretsBroker(default_ttl_seconds=1)
    lease = broker.issue("run-a", "TOKEN", "value", ttl_seconds=1)
    time.sleep(1.05)

    assert not broker.is_valid(lease.lease_id, run_id="run-a")
    with pytest.raises(SecretAccessError, match="expired"):
        broker.get("run-a", lease.lease_id, lease.access_token)


@pytest.mark.parametrize("operation", ["revoke", "mark_compromised"])
def test_revocation_and_compromise_disable_access(operation):
    broker = SecretsBroker()
    lease = broker.issue("run-a", "TOKEN", "secret")

    getattr(broker, operation)(lease.lease_id, run_id="run-a")

    assert not broker.is_valid(lease.lease_id, run_id="run-a")
    with pytest.raises(SecretAccessError):
        broker.get("run-a", lease.lease_id, lease.access_token)


def test_audit_events_never_include_secret_value():
    broker = SecretsBroker()
    lease = broker.issue("run-a", "TOKEN", "highly-sensitive")
    broker.get("run-a", lease.lease_id, lease.access_token)

    assert all("highly-sensitive" not in repr(event) for event in broker.audit_events)
    assert broker.audit_events[-1]["event"] == "secret_accessed"


def test_wrong_capability_cannot_retrieve_secret():
    broker = SecretsBroker()
    lease = broker.issue("run-a", "TOKEN", "secret")

    with pytest.raises(SecretAccessError):
        broker.get("run-a", lease.lease_id, "wrong-token")
