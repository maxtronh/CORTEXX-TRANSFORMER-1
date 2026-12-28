"""Bounded read-only NOAA CRW v3.1 Northern Hemisphere SST context."""
import csv
from datetime import date, datetime, timezone
import hashlib
import io
import math
import re
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

CORAL_URL = "https://www.coralreefwatch.noaa.gov/data_current/5km/v3.1_op/daily/csv/5km-v3.1_stats_mean-reef-sst_north_dailyupdate.csv"
PRODUCT_URL = "https://www.coralreefwatch.noaa.gov/product/5km/index_5km_mean-reef-sst_hemisphere-north.php"
MAX_BYTES = 3_000_000
TIMEOUT = 12
_HEADER = ("Year", "Month", "Day", "Date", "Global", "Pacific", "Atlantic", "Indian")
_CAVEAT = ("Daily mean SST across Northern Hemisphere reef-associated 5 km pixels "
           "(NOAA Coral Reef Watch CoralTemp v3.1, Global column within Northern Hemisphere product). "
           "Regional aggregate context only: not reef-local, direct reef health, bleaching, or forecast evidence.")

class CoralContextError(ValueError):
    """Bounded public error identifiers; never reflects raw provider data."""

class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise CoralContextError("coral_redirect_rejected")

def _parse_date(values, upper):
    if any(not re.fullmatch(r"\d{1,4}", text) for text in values[:3]):
        raise CoralContextError("coral_date")
    if len(values[0]) != 4 or len(values[1]) > 2 or len(values[2]) > 2:
        raise CoralContextError("coral_date")
    try:
        day = date(*(int(v) for v in values[:3]))
    except ValueError:
        raise CoralContextError("coral_date") from None
    if day < date(1985, 1, 1) or day > upper:
        raise CoralContextError("coral_date")
    # The Date field must independently encode the same calendar day.
    date_field = values[3]
    formats = (
        (r"\d{4}-\d{2}-\d{2}", "%Y-%m-%d"),
        (r"\d{4}/\d{1,2}/\d{1,2}", "%Y/%m/%d"),
        (r"\d{1,2}/\d{1,2}/\d{4}", "%m/%d/%Y"),
        (r"\d{8}", "%Y%m%d"),
    )
    for pattern, fmt in formats:
        if re.fullmatch(pattern, date_field):
            try:
                if datetime.strptime(date_field, fmt).date() == day:
                    return day
            except ValueError:
                pass
    raise CoralContextError("coral_date")

def _sst(value):
    # Strict finite decimal Celsius; no missing-value sentinel or exponent.
    if not re.fullmatch(r"-?\d{1,3}(?:\.\d{1,8})?", value):
        raise CoralContextError("coral_sst")
    number = float(value)
    if not math.isfinite(number) or not -3.0 <= number <= 45.0:
        raise CoralContextError("coral_sst")
    return number

def parse_coral_context(raw, *, retrieved_at):
    """Return the latest 7 chronological dates in the validated daily CSV."""
    if not isinstance(raw, bytes) or not 0 < len(raw) <= MAX_BYTES:
        raise CoralContextError("coral_size")
    if not isinstance(retrieved_at, datetime) or retrieved_at.utcoffset() is None:
        raise CoralContextError("coral_retrieval")
    retrieved_at = retrieved_at.astimezone(timezone.utc)
    try:
        reader = csv.reader(io.StringIO(raw.decode("utf-8-sig"), newline=""), strict=True)
        if tuple(cell.strip() for cell in next(reader, ())) != _HEADER:
            raise CoralContextError("coral_schema")
        records = {}

        for row in reader:
            if len(row) != len(_HEADER):
                raise CoralContextError("coral_schema")
            row = [cell.strip() for cell in row]
            observed = _parse_date(row, retrieved_at.date())
            if observed in records:
                raise CoralContextError("coral_duplicate")

            series = [_sst(value) for value in row[4:]]
            records[observed] = series[0]
    except (UnicodeError, csv.Error):
        raise CoralContextError("coral_csv") from None
    if len(records) < 7:
        raise CoralContextError("coral_insufficient")
    rows = [[day.isoformat(), records[day]] for day in sorted(records)[-7:]]
    return {
        "slug": "14-coral-reef",
        "provider": "NOAA Coral Reef Watch",
        "location": "Northern Hemisphere reef-associated pixels (combined basins)",
        "metric": "Daily mean reef-associated SST (CoralTemp v3.1)",
        "units": "deg C",
        "rows": rows,
        "observed_at": rows[-1][0],
        "retrieved_at": retrieved_at.isoformat(),
        "sha256": hashlib.sha256(raw).hexdigest(),
        "url": CORAL_URL,
        "mode": "provider_response",
        "provenance": "observed_context",
        "caveat": _CAVEAT,
    }

def fetch_coral_context():
    """Fetch only the fixed official NOAA CSV; fail closed on any anomalies."""
    try:
        req = Request(CORAL_URL, headers={"Accept": "text/csv,text/plain,application/octet-stream",
                                         "Accept-Encoding": "identity",
                                         "User-Agent": "CORTEX-ArchiveContext/1.0"})
        with build_opener(_NoRedirect(), ProxyHandler({})).open(req, timeout=TIMEOUT) as response:
            if response.status != 200 or response.geturl() != CORAL_URL:
                raise CoralContextError("coral_http")
            if response.headers.get_content_type() not in ("text/csv", "text/plain", "application/octet-stream"):
                raise CoralContextError("coral_content_type")
            if response.headers.get("Content-Encoding", "identity").lower() != "identity":
                raise CoralContextError("coral_encoding")
            length = response.headers.get("Content-Length")
            if length is not None and (not length.isdigit() or len(length) > 10 or not 0 < int(length) <= MAX_BYTES):
                raise CoralContextError("coral_size")
            raw = response.read(MAX_BYTES + 1)
            if length is not None and len(raw) != int(length):
                raise CoralContextError("coral_incomplete")
        return parse_coral_context(raw, retrieved_at=datetime.now(timezone.utc))
    except CoralContextError:
        raise
    except Exception:
        raise CoralContextError("coral_unavailable") from None
