"""Offline unit tests for the owner operations status projection."""
import copy
import json
import unittest

import operations_status
import sources

class OperationsStatusTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.archive = sources.archive()

    def overview(self, data=None, **kwargs):
        options = {"auth_config": False, "bundle_ok": True, "hosted": False}
        options.update(kwargs)
        return operations_status.build_overview(self.archive if data is None else data, **options)

    def test_real_archive_counts_quality_hold_and_catalog(self):
        summary = self.overview()
        self.assertEqual(summary["counts"], {"total": 20, "archive": 11, "unknown": 8, "quality_hold": 1})
        self.assertEqual(summary["runtime"]["archive_extracts"], 12)
        self.assertEqual([m["project_id"] for m in summary["modules"]], list(range(1, 21)))
        coastal = summary["modules"][3]
        self.assertEqual(coastal["archive_state"], "quality_hold")
        self.assertEqual(coastal["record_count"], 3)
        self.assertIn("withheld", coastal["notes"])
        self.assertEqual(summary["modules"][15]["observed_at"], "2023-12")
        self.assertEqual(summary["modules"][19]["observed_at"], "2021")
        self.assertTrue(all(m["provider_state"] == "not_checked" for m in summary["modules"]))
        self.assertTrue(summary["generated_at"].endswith("+00:00"))

    def test_no_archive_or_invalid_shape_fails_closed(self):
        for data in ({}, [], {"items": []}, {"items": {"02-agriculture": "invalid"}}):
            with self.subTest(data=data):
                summary = self.overview(data)
                self.assertEqual(summary["counts"], {"total": 20, "archive": 0, "unknown": 20, "quality_hold": 0})
                self.assertEqual(summary["runtime"]["archive_validation"], "unavailable")

    def test_malformed_date_identity_or_provider_not_accepted(self):
        for field, value in (("slug", "garbage"), ("project_id", True),
                             ("provider", "secret"), ("rows", [["2024-02-30"]]),
                             ("retrieved_at", "2026-13-01T00:00:00Z"), ("rows", []),
                             ("retrieved_at", "2026-01-01T00:00:00+0000"),
                             ("retrieved_at", "2026-01-01T00:00:00+25:00")):
            with self.subTest(field=field, value=value):
                data = copy.deepcopy(self.archive)
                data["items"]["02-agriculture"][field] = value
                summary = self.overview(data)
                self.assertEqual(summary["modules"][1]["archive_state"], "unknown")
                self.assertIsNone(summary["modules"][1]["source"])
        for raw, expected in (
            ("2026-12-24T04:50:33+05:30", "2026-12-23T23:20:33+00:00"),
            ("2026-12-24T04:50:33+05", "2026-12-23T23:50:33+00:00"),
            ("2026-12-24T04:50:33Z", "2026-12-24T04:50:33+00:00"),
        ):
            with self.subTest(retrieved_at=raw):
                data = copy.deepcopy(self.archive)
                data["items"]["02-agriculture"]["retrieved_at"] = raw
                self.assertEqual(self.overview(data)["modules"][1]["retrieved_at"], expected)

    def test_secret_fields_are_never_reflected(self):
        secret = "PRIVATE_KEY_TOKEN owner@example.net C:\\Users\\secret https://private.test/?key=secret"
        data = copy.deepcopy(self.archive)
        for entry in data["items"].values():
            for key in ("title", "url", "region", "location", "caveat", "evidence_role", "context", "authorization"):
                entry[key] = secret
            entry["rows"][0][1] = secret
        data["catalog"] = [{"name": secret, "slug": secret}]
        summary = self.overview(data, auth_config=secret, bundle_ok=secret, hosted=secret,
                                db_state=secret, provider_state=secret)
        rendered = json.dumps(summary)
        for forbidden in ("PRIVATE_KEY_TOKEN", "owner@example.net", "private.test", "secret"):
            self.assertNotIn(forbidden, rendered)
        self.assertEqual(summary["counts"]["archive"], 11)
        self.assertEqual(summary["checks"], {"auth_config": "not_configured", "bundle": "failed",
                                              "db": "not_checked", "provider": "not_checked"})

    def test_explicit_db_check_and_configuration_not_login_claim(self):
        summary = self.overview(hosted=True, auth_config=True, db_state="verified_read")
        self.assertEqual(summary["mode"], "hosted")
        self.assertEqual(summary["checks"], {"auth_config": "configured", "bundle": "verified",
                                              "db": "verified_read", "provider": "not_checked"})
        self.assertEqual(summary["runtime"]["durable_security_state"], "local_single_worker")
        self.assertFalse(summary["runtime"]["bearer_tokens_persisted"])

if __name__ == "__main__":
    unittest.main()
