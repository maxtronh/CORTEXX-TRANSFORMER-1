"""SLSA Provenance v1 statement creation and cosign-backed verification.

This module never treats a digest or placeholder value as a cryptographic signature.
"""

from __future__ import annotations

import hashlib
import json
import re
import shutil
import subprocess
import tempfile
import uuid
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

IN_TOTO_TYPE = "https://in-toto.io/Statement/v1"
SLSA_PREDICATE_TYPE = "https://slsa.dev/provenance/v1"
DEFAULT_BUILD_TYPE = "https://cortexx.example/build-types/generic/v1"
SENSITIVE_ENV_NAME = ("SECRET", "TOKEN", "PASSWORD", "CREDENTIAL", "PRIVATE_KEY", "API_KEY")


@dataclass(frozen=True)
class BuildInputs:
    source_revision: str
    source_url: str
    build_command: str
    environment_variables: dict[str, str]
    build_tool: str
    extra_metadata: dict[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        for name in ("source_revision", "source_url", "build_command", "build_tool"):
            value = getattr(self, name)
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"{name} is required")
        parsed = urlparse(self.source_url)
        if (
            parsed.scheme not in {"https", "ssh"}
            or not parsed.netloc
            or parsed.password is not None
            or parsed.query
            or (parsed.scheme == "https" and parsed.username is not None)
        ):
            raise ValueError("source_url must be an absolute HTTPS or SSH URL")
        if not isinstance(self.environment_variables, dict) or any(
            not isinstance(key, str) or not isinstance(value, str)
            for key, value in self.environment_variables.items()
        ):
            raise ValueError("environment variable names and values must be strings")
        if not isinstance(self.extra_metadata, dict):
            raise ValueError("extra_metadata must be a mapping")


@dataclass(frozen=True)
class SLSAProvenance:
    statement: dict[str, Any]
    domain: str

    @property
    def subject(self) -> list[dict[str, Any]]:
        return self.statement["subject"]

    @property
    def predicate(self) -> dict[str, Any]:
        return self.statement["predicate"]

    @property
    def builder(self) -> dict[str, str]:
        return self.predicate["runDetails"]["builder"]

    @property
    def invocations(self) -> list[dict[str, Any]]:
        return [self.predicate["runDetails"]]

    @property
    def materials(self) -> list[dict[str, Any]]:
        return self.predicate["buildDefinition"]["resolvedDependencies"]

    @property
    def statement_id(self) -> str:
        return self.predicate["runDetails"]["metadata"]["invocationId"]

    @property
    def timestamp(self) -> float:
        value = self.predicate["runDetails"]["metadata"]["finishedOn"]
        return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()

    def to_dict(self) -> dict[str, Any]:
        return dict(self.statement)


class SLSAProvenanceGenerator:
    def __init__(
        self,
        builder_identity: str,
        domain: str = "cortexx",
        *,
        build_type: str = DEFAULT_BUILD_TYPE,
        timeout_seconds: int = 30,
    ) -> None:
        if not builder_identity.strip() or not domain.strip():
            raise ValueError("builder_identity and domain are required")
        if timeout_seconds <= 0:
            raise ValueError("timeout_seconds must be positive")
        self.builder_identity = builder_identity
        self.domain = domain
        self.build_type = build_type
        self.timeout_seconds = timeout_seconds

    def generate_provenance(
        self,
        build_inputs: BuildInputs,
        artifact_bytes: bytes,
        invocation_id: str | None = None,
        artifact_uri: str = "artifact",
    ) -> SLSAProvenance:
        if not isinstance(artifact_bytes, bytes):
            raise TypeError("artifact_bytes must be bytes")
        if not artifact_uri.strip():
            raise ValueError("artifact_uri is required")
        now = datetime.now(UTC).isoformat().replace("+00:00", "Z")
        invocation = invocation_id or f"slsa-{uuid.uuid4()}"
        digest = hashlib.sha256(artifact_bytes).hexdigest()
        environment = {
            key: "[REDACTED]" if any(part in key.upper() for part in SENSITIVE_ENV_NAME)
            else _redact_text(value)
            for key, value in sorted(build_inputs.environment_variables.items())
        }
        source_digest = {"gitCommit": build_inputs.source_revision}
        statement = {
            "_type": IN_TOTO_TYPE,
            "subject": [{"name": artifact_uri, "digest": {"sha256": digest}}],
            "predicateType": SLSA_PREDICATE_TYPE,
            "predicate": {
                "buildDefinition": {
                    "buildType": self.build_type,
                    "externalParameters": {
                        "source": {"uri": build_inputs.source_url},
                        "command": _redact_text(build_inputs.build_command),
                    },
                    "internalParameters": {
                        "buildTool": build_inputs.build_tool,
                        "environment": environment,
                        "domain": self.domain,
                        "metadata": _redact_metadata(build_inputs.extra_metadata),
                    },
                    "resolvedDependencies": [
                        {"uri": build_inputs.source_url, "digest": source_digest}
                    ],
                },
                "runDetails": {
                    "builder": {"id": self.builder_identity},
                    "metadata": {
                        "invocationId": invocation,
                        "startedOn": now,
                        "finishedOn": now,
                    },
                    "byproducts": [],
                },
            },
        }
        return SLSAProvenance(statement=statement, domain=self.domain)

    def sign_provenance(
        self,
        provenance: SLSAProvenance,
        *,
        cosign_path: str = "cosign",
        key_path: str | None = None,
    ) -> dict[str, str]:
        cosign = shutil.which(cosign_path)
        if cosign is None:
            raise FileNotFoundError(f"cosign executable not found: {cosign_path}")
        if key_path is None or not Path(key_path).is_file():
            raise FileNotFoundError("a readable cosign private key path is required")
        with tempfile.TemporaryDirectory(prefix="cortexx-slsa-") as temp_dir:
            payload_path = Path(temp_dir, "provenance.json")
            signature_path = Path(temp_dir, "provenance.sig")
            payload_path.write_bytes(_canonical_json(provenance.to_dict()))
            subprocess.run(
                [
                    cosign, "sign-blob", "--yes", "--key", str(Path(key_path).resolve()),
                    "--output-signature", str(signature_path), str(payload_path),
                ],
                check=True,
                capture_output=True,
                timeout=self.timeout_seconds,
            )
            signature = signature_path.read_text(encoding="utf-8").strip()
            if not signature:
                raise RuntimeError("cosign completed without producing a signature")
            return {"status": "signed", "signature": signature}

    def verify_provenance(
        self,
        provenance: SLSAProvenance,
        signature: str,
        *,
        artifact_bytes: bytes | None = None,
        cosign_path: str = "cosign",
        public_key_path: str | None = None,
        expected_builder: str | None = None,
    ) -> dict[str, Any]:
        statement = provenance.to_dict()
        predicate = statement.get("predicate")
        predicate = predicate if isinstance(predicate, dict) else {}
        build_definition = predicate.get("buildDefinition")
        build_definition = build_definition if isinstance(build_definition, dict) else {}
        run_details = predicate.get("runDetails")
        run_details = run_details if isinstance(run_details, dict) else {}
        builder = run_details.get("builder")
        builder = builder if isinstance(builder, dict) else {}
        metadata = run_details.get("metadata")
        metadata = metadata if isinstance(metadata, dict) else {}
        subjects = statement.get("subject")
        subjects = subjects if isinstance(subjects, list) else []
        materials = build_definition.get("resolvedDependencies")
        materials = materials if isinstance(materials, list) else []
        checks: dict[str, bool] = {
            "in_toto_statement_type_valid": statement.get("_type") == IN_TOTO_TYPE,
            "predicate_type_valid": statement.get("predicateType") == SLSA_PREDICATE_TYPE,
            "subject_digest_valid": (
                bool(subjects)
                and all(
                    isinstance(item, dict)
                    and isinstance(item.get("digest"), dict)
                    and re_full_sha256(item["digest"].get("sha256"))
                    for item in subjects
                )
            ),
            "builder_identity_present": isinstance(builder.get("id"), str) and bool(builder["id"]),
            "materials_present": bool(materials),
            "invocation_fields_complete": bool(
                metadata.get("invocationId")
                and metadata.get("startedOn")
                and metadata.get("finishedOn")
                and build_definition.get("buildType")
            ),
            "builder_identity_matches": (
                expected_builder is None or builder.get("id") == expected_builder
            ),
            "artifact_digest_matches": (
                artifact_bytes is None
                or any(
                    isinstance(item, dict)
                    and isinstance(item.get("digest"), dict)
                    and item["digest"].get("sha256")
                    == hashlib.sha256(artifact_bytes).hexdigest()
                    for item in subjects
                )
            ),
        }
        signature_ok = False
        signature_error: str | None = None
        cosign = shutil.which(cosign_path)
        if not isinstance(signature, str) or not signature:
            signature_error = "signature_missing"
        elif public_key_path is None or not Path(public_key_path).is_file():
            signature_error = "verification_key_missing"
        elif cosign is None:
            signature_error = "cosign_unavailable"
        else:
            with tempfile.TemporaryDirectory(prefix="cortexx-slsa-") as temp_dir:
                payload_path = Path(temp_dir, "provenance.json")
                signature_path = Path(temp_dir, "provenance.sig")
                payload_path.write_bytes(_canonical_json(statement))
                signature_path.write_text(signature, encoding="utf-8")
                try:
                    result = subprocess.run(
                        [
                            cosign, "verify-blob", "--key",
                            str(Path(public_key_path).resolve()), "--signature",
                            str(signature_path), str(payload_path),
                        ],
                        check=False,
                        capture_output=True,
                        timeout=self.timeout_seconds,
                    )
                    signature_ok = result.returncode == 0
                    if not signature_ok:
                        signature_error = "signature_verification_failed"
                except (OSError, subprocess.SubprocessError) as exc:
                    signature_error = f"cosign_error:{type(exc).__name__}"
        checks["cosign_verification_successful"] = signature_ok
        errors = [name for name, passed in checks.items() if not passed]
        if signature_error is not None:
            errors.append(signature_error)
        return {
            "valid": not errors,
            "checks": [name for name, passed in checks.items() if passed],
            "failed_checks": [name for name, passed in checks.items() if not passed],
            "errors": errors,
        }


def re_full_sha256(value: Any) -> bool:
    return isinstance(value, str) and len(value) == 64 and all(
        char in "0123456789abcdefABCDEF" for char in value
    )


def _canonical_json(value: dict[str, Any]) -> bytes:
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def _redact_text(value: str) -> str:
    return re.sub(
        r"(?i)\b(password|passwd|secret|token|api[_-]?key)\b(\s*[:=]\s*)[^\s,;]+",
        r"\1\2[REDACTED]",
        value,
    )


def _redact_metadata(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            str(key): "[REDACTED]"
            if any(part in str(key).upper() for part in SENSITIVE_ENV_NAME)
            else _redact_metadata(item)
            for key, item in value.items()
        }
    if isinstance(value, list):
        return [_redact_metadata(item) for item in value]
    if isinstance(value, str):
        return _redact_text(value)
    return value


if __name__ == "__main__":
    inputs = BuildInputs(
        source_revision="demo-not-a-release-commit",
        source_url="https://github.com/example/cortexx",
        build_command="python -m build",
        environment_variables={"CI": "true", "API_TOKEN": "never-record-this"},
        build_tool="python-build",
    )
    generator = SLSAProvenanceGenerator("local-demo-builder")
    statement = generator.generate_provenance(inputs, b"demo artifact")
    verification = generator.verify_provenance(statement, "")
    print(
        json.dumps(
            {"statement": statement.to_dict(), "unsigned_verification": verification},
            indent=2,
        )
    )
