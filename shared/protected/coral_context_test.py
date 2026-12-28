"""Offline tests for the fixed public NOAA Coral Reef Watch adapter."""
from datetime import datetime, timezone
import hashlib
import unittest
from unittest.mock import patch

import coral_context as coral

NOW = datetime(2026, 12, 25, tzinfo=timezone.utc)
HEADER = b"Year, Month, Day, Date, Global, Pacific, Atlantic, Indian\n"
ROWS = ["2026,12,%s,2026-12-%s,26.%s,27.1,26.2,25.3\n" % (d, d, d) for d in range(17,25)]
# Replace literal escaped newlines from fixture strings with actual separators.
RAW = HEADER.replace(b"\\n",b"\n") + "".join(ROWS).replace("\\n","\n").encode()

class CoralContextTest(unittest.TestCase):
    def parse(self, raw=RAW):
        return coral.parse_coral_context(raw, retrieved_at=NOW)

    def test_latest_seven_and_metadata(self):
        result = self.parse()
        self.assertEqual(len(result["rows"]), 7)
        self.assertEqual(result["rows"][0], ["2026-12-18", 26.18])
        self.assertEqual(result["rows"][-1], ["2026-12-24", 26.24])
        self.assertEqual(result["observed_at"], "2026-12-24")
        self.assertEqual(result["retrieved_at"], NOW.isoformat())
        self.assertEqual(result["sha256"], hashlib.sha256(RAW).hexdigest())
        self.assertEqual(result["units"], "deg C")
        self.assertIn("Northern Hemisphere", result["location"])
        self.assertIn("not reef-local", result["caveat"])
        self.assertEqual(result["url"], coral.CORAL_URL)

    def test_malformed_csv_fails_closed(self):
        for original, bad in [(b"Global", b"Unknown"), (b"2026-12-24", b"2026-12-25"),
                              (b"2026-12-24", b"2026-02-30"), (b"26.24", b"NaN"),
                              (b"26.24", b"Infinity"), (b"26.24", b"99"),
                              (b"27.1", b"SECRET_TOKEN"), (b"2026,12,24", b"2027,12,24")]:
            with self.subTest(bad=bad):
                with self.assertRaisesRegex(coral.CoralContextError, r"^coral_") as err:
                    self.parse(RAW.replace(original,bad))
                self.assertNotIn("SECRET_TOKEN", str(err.exception))

    def test_size_order_and_insufficient(self):
        for raw in (b"x"*(coral.MAX_BYTES+1), b"", RAW + RAW.splitlines()[-1]+b"\n",
                    b"\n".join(RAW.splitlines()[:4])+b"\n"):
            with self.subTest(length=len(raw)), self.assertRaises(coral.CoralContextError):
                self.parse(raw)

    def test_provider_order_independent(self):
        lines = RAW.splitlines()
        reversed_raw = b"\n".join([lines[0], *reversed(lines[1:])]) + b"\n"
        self.assertEqual(self.parse(reversed_raw)["rows"], self.parse(RAW)["rows"])

    def test_transport_error_is_bounded(self):
        with patch.object(coral, "build_opener", side_effect=OSError("SECRET_TOKEN")):
            with self.assertRaisesRegex(coral.CoralContextError, r"^coral_unavailable$"):
                coral.fetch_coral_context()

if __name__ == "__main__":
    unittest.main()
