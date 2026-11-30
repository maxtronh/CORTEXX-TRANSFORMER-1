from __future__ import annotations

import csv
import io
import math
import time
import urllib.error
import urllib.request
from collections import Counter
from collections.abc import Callable
from dataclasses import replace
from datetime import UTC, date, datetime
from datetime import time as datetime_time
from typing import Any
from urllib.parse import quote

from .models import (
    BoundingBox,
    ConfidenceLevel,
    FireObservation,
    FirmsQueryResult,
    FirmsSource,
    ParseResult,
)

FIRMS_AREA_API = "https://firms.modaps.eosdis.nasa.gov/api/area/csv"
MAX_DAYS_PER_REQUEST = 5
MAX_RESPONSE_BYTES = 20 * 1024 * 1024


class FirmsApiError(RuntimeError):
    """Raised when the FIRMS service returns an unusable response."""


def parse_firms_csv(payload: bytes | str, source: FirmsSource | str) -> ParseResult:
    selected_source = _parse_source(source)
    if isinstance(payload, bytes):
        try:
            text = payload.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise FirmsApiError("FIRMS response was not valid UTF-8 CSV") from None
    elif isinstance(payload, str):
        text = payload.lstrip("\ufeff")
    else:
        raise TypeError("payload must be bytes or text")

    if not text.strip():
        return ParseResult((), 0, 0, {})

    reader = csv.DictReader(io.StringIO(text, newline=""))
    if not reader.fieldnames:
        raise FirmsApiError("FIRMS response did not contain a CSV header")
    normalized_fields = {name.strip().lower() for name in reader.fieldnames if name}
    required = {"latitude", "longitude", "acq_date", "acq_time"}
    if not required.issubset(normalized_fields):
        raise FirmsApiError("FIRMS response did not contain the expected observation columns")

    observations: list[FireObservation] = []
    seen: set[tuple[float, float, datetime, str, str]] = set()
    rejected = Counter()
    duplicate_rows = 0

    for row in reader:
        normalized = {
            (key or "").strip().lower(): (value or "").strip()
            for key, value in row.items()
            if key is not None
        }
        try:
            latitude = _required_float(normalized, "latitude")
            longitude = _required_float(normalized, "longitude")
            if not -90 <= latitude <= 90 or not -180 <= longitude <= 180:
                raise ValueError("coordinate_out_of_range")
        except ValueError as exc:
            reason = str(exc)
            rejected[reason if reason == "coordinate_out_of_range" else "invalid_coordinates"] += 1
            continue

        try:
            acquired_at = _parse_acquisition_time(
                normalized.get("acq_date", ""),
                normalized.get("acq_time", ""),
            )
        except ValueError:
            rejected["invalid_acquisition_time"] += 1
            continue

        satellite = normalized.get("satellite") or selected_source.value
        instrument = normalized.get("instrument") or (
            "MODIS" if selected_source.value.startswith("MODIS") else "VIIRS"
        )
        key = (round(latitude, 6), round(longitude, 6), acquired_at, satellite, instrument)
        if key in seen:
            duplicate_rows += 1
            continue
        seen.add(key)

        confidence_raw = normalized.get("confidence") or None
        observations.append(
            FireObservation(
                latitude=latitude,
                longitude=longitude,
                acquired_at=acquired_at,
                source=selected_source,
                satellite=satellite,
                instrument=instrument,
                confidence_raw=confidence_raw,
                confidence_level=normalize_confidence(confidence_raw),
                frp_mw=_optional_float(normalized, "frp"),
                bright_ti4_k=_optional_float(normalized, "bright_ti4"),
                bright_ti5_k=_optional_float(normalized, "bright_ti5"),
                bright_t31_k=_optional_float(normalized, "bright_t31"),
                scan_km=_optional_float(normalized, "scan"),
                track_km=_optional_float(normalized, "track"),
                daynight=normalized.get("daynight") or None,
                version=normalized.get("version") or None,
                raw=normalized,
            )
        )

    return ParseResult(
        observations=tuple(observations),
        rejected_rows=sum(rejected.values()),
        duplicate_rows=duplicate_rows,
        rejection_reasons=dict(rejected),
    )


def normalize_confidence(value: str | None) -> ConfidenceLevel | None:
    if value is None or not value.strip():
        return None
    normalized = value.strip().lower()
    categorical = {
        "l": ConfidenceLevel.LOW,
        "low": ConfidenceLevel.LOW,
        "n": ConfidenceLevel.NOMINAL,
        "nominal": ConfidenceLevel.NOMINAL,
        "h": ConfidenceLevel.HIGH,
        "high": ConfidenceLevel.HIGH,
    }
    if normalized in categorical:
        return categorical[normalized]
    try:
        numeric = float(normalized)
    except ValueError:
        return None
    if not math.isfinite(numeric) or not 0 <= numeric <= 100:
        return None
    if numeric <= 30:
        return ConfidenceLevel.LOW
    if numeric >= 80:
        return ConfidenceLevel.HIGH
    return ConfidenceLevel.NOMINAL


class FirmsClient:
    """Small FIRMS Area API client with bounded queries, retry, and in-memory caching."""

    def __init__(
        self,
        map_key: str,
        *,
        timeout_seconds: float = 15,
        retries: int = 2,
        cache_ttl_seconds: float = 300,
        opener: Callable[..., Any] | None = None,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
        max_response_bytes: int = MAX_RESPONSE_BYTES,
    ) -> None:
        if not isinstance(map_key, str) or not map_key.strip():
            raise ValueError("FIRMS MAP_KEY is required")
        if (
            isinstance(timeout_seconds, bool)
            or not isinstance(timeout_seconds, (int, float))
            or not math.isfinite(timeout_seconds)
            or timeout_seconds <= 0
        ):
            raise ValueError("timeout_seconds must be a positive finite number")
        if isinstance(retries, bool) or not isinstance(retries, int) or retries < 0:
            raise ValueError("retries must be a non-negative integer")
        if (
            isinstance(cache_ttl_seconds, bool)
            or not isinstance(cache_ttl_seconds, (int, float))
            or not math.isfinite(cache_ttl_seconds)
            or cache_ttl_seconds < 0
        ):
            raise ValueError("cache_ttl_seconds must be a non-negative finite number")
        if (
            isinstance(max_response_bytes, bool)
            or not isinstance(max_response_bytes, int)
            or max_response_bytes <= 0
        ):
            raise ValueError("max_response_bytes must be a positive integer")

        self._map_key = map_key.strip()
        self.timeout_seconds = float(timeout_seconds)
        self.retries = retries
        self.cache_ttl_seconds = float(cache_ttl_seconds)
        self._opener = opener or urllib.request.urlopen
        self._sleep = sleep
        self._clock = clock
        self._max_response_bytes = max_response_bytes
        self._cache: dict[
            tuple[str, str, int, date | None],
            tuple[float, FirmsQueryResult],
        ] = {}

    def fetch_area(
        self,
        source: FirmsSource | str,
        bbox: BoundingBox,
        *,
        days: int = 1,
        start_date: date | str | None = None,
    ) -> FirmsQueryResult:
        selected_source = _parse_source(source)
        if not isinstance(bbox, BoundingBox):
            raise TypeError("bbox must be a BoundingBox")
        if (
            isinstance(days, bool)
            or not isinstance(days, int)
            or not 1 <= days <= MAX_DAYS_PER_REQUEST
        ):
            raise ValueError("days must be an integer from 1 to 5")
        query_date = _parse_date(start_date)
        if query_date is not None and query_date > datetime.now(UTC).date():
            raise ValueError("start_date cannot be in the future")

        cache_key = (selected_source.value, bbox.to_api_path(), days, query_date)
        now = self._clock()
        cached = self._cache.get(cache_key)
        if cached is not None:
            expires_at, result = cached
            if now < expires_at:
                return replace(result, cache_hit=True)
            del self._cache[cache_key]

        payload = self._download(selected_source, bbox, days, query_date)
        parsed = parse_firms_csv(payload, selected_source)
        result = FirmsQueryResult(
            source=selected_source,
            bbox=bbox,
            days=days,
            start_date=query_date,
            retrieved_at=datetime.now(UTC),
            observations=parsed.observations,
            rejected_rows=parsed.rejected_rows,
            duplicate_rows=parsed.duplicate_rows,
            rejection_reasons=parsed.rejection_reasons,
        )
        if self.cache_ttl_seconds:
            self._cache[cache_key] = (
                self._clock() + self.cache_ttl_seconds,
                result,
            )
        return result

    def _download(
        self,
        source: FirmsSource,
        bbox: BoundingBox,
        days: int,
        query_date: date | None,
    ) -> bytes:
        path_parts = [
            quote(self._map_key, safe=""),
            quote(source.value, safe=""),
            quote(bbox.to_api_path(), safe=","),
            str(days),
        ]
        if query_date is not None:
            path_parts.append(query_date.isoformat())
        url = f"{FIRMS_AREA_API}/{'/'.join(path_parts)}"
        request = urllib.request.Request(
            url,
            headers={
                "Accept": "text/csv",
                "User-Agent": "nasa-wildfire-intelligence/0.1",
            },
        )
        retryable_statuses = {429, 500, 502, 503, 504}

        for attempt in range(self.retries + 1):
            try:
                with self._opener(request, timeout=self.timeout_seconds) as response:
                    status = int(getattr(response, "status", 200))
                    if status != 200:
                        if status in retryable_statuses and attempt < self.retries:
                            self._sleep(0.25 * (2**attempt))
                            continue
                        raise FirmsApiError(f"FIRMS returned HTTP {status}")
                    payload = response.read(self._max_response_bytes + 1)
                    if len(payload) > self._max_response_bytes:
                        raise FirmsApiError("FIRMS response exceeded the configured size limit")
                    return payload
            except urllib.error.HTTPError as exc:
                if exc.code in retryable_statuses and attempt < self.retries:
                    self._sleep(0.25 * (2**attempt))
                    continue
                raise FirmsApiError(f"FIRMS returned HTTP {exc.code}") from None
            except FirmsApiError:
                raise
            except (OSError, urllib.error.URLError) as exc:
                if attempt < self.retries:
                    self._sleep(0.25 * (2**attempt))
                    continue
                raise FirmsApiError(
                    f"FIRMS request failed after {attempt + 1} attempts "
                    f"({type(exc).__name__})"
                ) from None
        raise FirmsApiError("FIRMS request failed after exhausting retries")


def _parse_source(source: FirmsSource | str) -> FirmsSource:
    try:
        return source if isinstance(source, FirmsSource) else FirmsSource(source)
    except (TypeError, ValueError):
        raise ValueError("source is not a supported NASA FIRMS product") from None


def _parse_date(value: date | str | None) -> date | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        raise ValueError("start_date must be a date, not a datetime")
    if isinstance(value, date):
        return value
    if not isinstance(value, str):
        raise ValueError("start_date must use YYYY-MM-DD format")
    try:
        parsed_date = date.fromisoformat(value)
    except ValueError:
        raise ValueError("start_date must use YYYY-MM-DD format") from None
    if parsed_date.isoformat() != value:
        raise ValueError("start_date must use YYYY-MM-DD format")
    return parsed_date


def _required_float(row: dict[str, str], field: str) -> float:
    try:
        value = float(row[field])
    except (KeyError, TypeError, ValueError):
        raise ValueError(f"invalid_{field}") from None
    if not math.isfinite(value):
        raise ValueError(f"invalid_{field}")
    return value


def _optional_float(row: dict[str, str], field: str) -> float | None:
    value = row.get(field, "")
    if not value:
        return None
    try:
        number = float(value)
    except ValueError:
        return None
    return number if math.isfinite(number) else None


def _parse_acquisition_time(acq_date: str, acq_time: str) -> datetime:
    try:
        acquisition_date = date.fromisoformat(acq_date)
        if acquisition_date.isoformat() != acq_date:
            raise ValueError
        if not acq_time.isdigit() or len(acq_time) > 4:
            raise ValueError
        normalized_time = acq_time.zfill(4)
        hour = int(normalized_time[:2])
        minute = int(normalized_time[2:])
        return datetime.combine(
            acquisition_date,
            datetime_time(hour=hour, minute=minute, tzinfo=UTC),
        )
    except ValueError:
        raise ValueError("invalid_acquisition_time") from None
