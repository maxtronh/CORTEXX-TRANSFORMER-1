import hashlib
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest

from supply_chain.slsa_provenance import BuildInputs, SLSAProvenanceGenerator


def inputs(**changes):
    values = {
        "source_revision": "a" * 40,
        "source_url": "https://github.com/example/project",
        "build_command": "python -m build",
        "environment_variables": {
            "CI": "true",
            "API_TOKEN": "secret-value",
        },
        "build_tool": "python-build",
    }
    values.update(changes)
    return BuildInputs(**values)


def generated():
    generator = SLSAProvenanceGenerator("builder@example.invalid", domain="test")
    provenance = generator.generate_provenance(
        inputs(), b"artifact bytes", invocation_id="invocation-1"
    )
    return generator, provenance


def test_statement_has_in_toto_slsa_v1_shape_and_artifact_digest():
    _, provenance = generated()

    assert provenance.statement["_type"] == "https://in-toto.io/Statement/v1"
    assert provenance.statement["predicateType"] == "https://slsa.dev/provenance/v1"
    assert provenance.subject[0]["digest"]["sha256"] == hashlib.sha256(
        b"artifact bytes"
    ).hexdigest()
    assert provenance.builder["id"] == "builder@example.invalid"
    assert provenance.predicate["buildDefinition"]["internalParameters"]["environment"][
        "API_TOKEN"
    ] == "[REDACTED]"
    assert "SLSA level" not in repr(provenance.to_dict())


def test_unsigned_provenance_is_never_reported_as_verified():
    generator, provenance = generated()

    result = generator.verify_provenance(provenance, "")

    assert result["valid"] is False
    assert "signature_missing" in result["errors"]
    assert "cosign_verification_successful" in result["failed_checks"]


def test_signing_requires_cosign_and_a_private_key(tmp_path):
    generator, provenance = generated()
    key = tmp_path / "key"
    key.write_text("test-only-placeholder", encoding="utf-8")

    with patch("supply_chain.slsa_provenance.shutil.which", return_value=None):
        with pytest.raises(FileNotFoundError, match="cosign executable"):
            generator.sign_provenance(provenance, key_path=str(key))


def test_cosign_wrapper_sign_verify_and_reject_bad_signature(tmp_path):
    generator, provenance = generated()
    private_key = tmp_path / "private.key"
    public_key = tmp_path / "public.key"
    private_key.write_text("test-only-key", encoding="utf-8")
    public_key.write_text("test-only-key", encoding="utf-8")

    def fake_cosign(command, **kwargs):
        if command[1] == "sign-blob":
            output_index = command.index("--output-signature") + 1
            Path(command[output_index]).write_text("mock-sig", encoding="utf-8")
            return subprocess.CompletedProcess(command, 0, stdout=b"", stderr=b"")
        signature_path = Path(command[command.index("--signature") + 1])
        code = 0 if signature_path.read_text(encoding="utf-8") == "mock-sig" else 1
        return subprocess.CompletedProcess(command, code, stdout=b"", stderr=b"")

    with (
        patch("supply_chain.slsa_provenance.shutil.which", return_value="cosign"),
        patch(
            "supply_chain.slsa_provenance.subprocess.run",
            side_effect=fake_cosign,
        ),
    ):
        signed = generator.sign_provenance(provenance, key_path=str(private_key))
        valid = generator.verify_provenance(
            provenance,
            signed["signature"],
            artifact_bytes=b"artifact bytes",
            public_key_path=str(public_key),
            expected_builder="builder@example.invalid",
        )
        altered = generator.verify_provenance(
            provenance,
            "bad-signature",
            artifact_bytes=b"altered artifact",
            public_key_path=str(public_key),
        )

    assert signed["status"] == "signed"
    assert valid["valid"] is True
    assert altered["valid"] is False
    assert "artifact_digest_matches" in altered["failed_checks"]
    assert "signature_verification_failed" in altered["errors"]


def test_unexpected_builder_fails_verification():
    generator, provenance = generated()

    result = generator.verify_provenance(
        provenance, "", expected_builder="unexpected-builder"
    )

    assert "builder_identity_matches" in result["failed_checks"]


def test_source_url_credentials_are_rejected():
    with pytest.raises(ValueError, match="source_url"):
        inputs(source_url="https://user:password@example.com/repo")
