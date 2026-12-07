# Security Review

## Finding

| # | Severity | File | Lines | Vulnerability | Confidence |
|---|----------|------|-------|---------------|------------|
| 1 | 🟡 MEDIUM | `security/demo_pipeline.py` | 99-106 | Previously, provenance hashed UTF-8 re-encoded display text; invalid UTF-8 bytes could be replaced during decoding, making the digest differ from the actual process output. Fixed by requiring and hashing the runtime's original stdout bytes. | 9/10 |

## Verification

- The fake runtime retains the exact stdout bytes while preserving decoded output for display.
- Regression tests cover invalid UTF-8 output and verify the provenance digest against the original bytes.
- Gate denial, scoped secret access, runtime failure propagation, audit run correlation, secret redaction, and fail-closed unsigned provenance are covered by the security tests.
- `FakeMicroVMAdapter` remains a host process, not a VM or security boundary. Audit telemetry remains observation-only; it is not a kernel eBPF probe.
- Unsigned provenance is reported invalid. Signing requires an external cosign setup and configured key.

## Separate Downloads Snapshot

The separate Downloads copy has no Git metadata. Its Gate Runner syntax error and
permission enum/string comparison were corrected locally and verified with two
focused unit tests. Those changes are not part of this repository's commit.
