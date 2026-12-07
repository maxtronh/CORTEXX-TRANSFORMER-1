from __future__ import annotations

import urllib.error
from datetime import date
from pathlib import Path
from typing import Any

import pytest

from wildfire_intelligence.firms import (
    FirmsApiError,
    FirmsClient,
    normalize_confidence,
    parse_firms_csv,
)
from wildfire_intelligence.models import BoundingBox, ConfidenceLevel, FirmsSource

FIXTURES = Path(__file__).parent / "fixtures"
SYNTHETIC_CSV = (FIXTURES / "synthetic_firms_fixture.csv").read_bytes()


class FakeResponse:
    status = 200

    def __init__(self, payload: bytes):
        self.payload = payload

    def __enter__(self) -> FakeResponse:
        return self

    def __exit__(self, *_args: Any) -> None:
        return None

    def read(self, size: int = -1) -> bytes:
        return self.payload if size < 0 else self.payload[:size]


def test_synthetic_fixture_normalizes_sensor_fields_and_utc_times():
    result = parse_firms_csv(SYNTHETIC_CSV, FirmsSource.VIIRS_NOAA20_NRT)

    assert len(result.observations) == 4
    observation = result.observations[0]
    assert observation.latitude == 38.5
    assert observation.longitude == -120.5
    assert observation.acquired_at.isoformat() == "2026-11-29T10:30:00+00:00"
    assert observation.confidence_raw == "h"
    assert observation.confidence_level is ConfidenceLevel.HIGH
    assert observation.frp_mw == 12.4
    assert observation.bright_ti4_k == 330.7
    assert observation.raw["type"] == "0"
    assert result.rejected_rows == 0
    assert result.duplicate_rows == 0


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("l", ConfidenceLevel.LOW),
        ("nominal", ConfidenceLevel.NOMINAL),
        ("90", ConfidenceLevel.HIGH),
        ("unknown", None),
        ("", None),
    ],
)
def test_confidence_normalization_preserves_unknown_categories(raw, expected):
    assert normalize_confidence(raw) is expected


def test_parser_rejects_bad_coordinates_and_acquisition_time():
    payload = (
        "latitude,longitude,acq_date,acq_time,satellite,instrument,confidence\n"
        "91,0,2026-11-29,1030,NOAA-20,VIIRS,h\n"
        "38,-120,not-a-date,1030,NOAA-20,VIIRS,n\n"
    )

    result = parse_firms_csv(payload, FirmsSource.VIIRS_NOAA20_NRT)

    assert result.observations == ()
    assert result.rejected_rows == 2
    assert result.rejection_reasons == {
        "coordinate_out_of_range": 1,
        "invalid_acquisition_time": 1,
    }


def test_parser_deduplicates_same_observation():
    row = (
        "latitude,longitude,acq_date,acq_time,satellite,instrument,frp\n"
        "38,-120,2026-11-29,1030,NOAA-20,VIIRS,10\n"
        "38,-120,2026-11-29,1030,NOAA-20,VIIRS,10\n"
    )

    result = parse_firms_csv(row, FirmsSource.VIIRS_NOAA20_NRT)

    assert len(result.observations) == 1
    assert result.duplicate_rows == 1


def test_parser_rejects_non_csv_service_error_without_echoing_payload():
    with pytest.raises(FirmsApiError, match="expected observation columns"):
        parse_firms_csv("Invalid MAP_KEY: do-not-echo-this", FirmsSource.MODIS_NRT)


def test_bounding_box_validation_and_area_path():
    bbox = BoundingBox(west=-123.5, south=37, east=-120, north=39.25)
    assert bbox.to_api_path() == "-123.5,37,-120,39.25"
    with pytest.raises(ValueError, match="longitude bounds"):
        BoundingBox(west=2, south=0, east=1, north=1)


def test_client_builds_official_bounded_date_url_and_caches_response():
    requests = []

    def opener(request, timeout):
        requests.append((request, timeout))
        return FakeResponse(SYNTHETIC_CSV)

    client = FirmsClient(
        "test-map-key",
        opener=opener,
        sleep=lambda _delay: None,
    )
    bbox = BoundingBox(west=-123.5, south=37, east=-120, north=39.25)

    first = client.fetch_area(
        FirmsSource.VIIRS_NOAA20_NRT,
        bbox,
        days=3,
        start_date=date(2026, 11, 29),
    )
    second = client.fetch_area(
        FirmsSource.VIIRS_NOAA20_NRT,
        bbox,
        days=3,
        start_date=date(2026, 11, 29),
    )

    assert len(requests) == 1
    request, timeout = requests[0]
    assert request.full_url.endswith(
        "/VIIRS_NOAA20_NRT/-123.5,37,-120,39.25/3/2026-11-29"
    )
    assert timeout == 15
    assert first.cache_hit is False
    assert second.cache_hit is True
    assert len(second.observations) == 4


def test_client_rejects_invalid_day_range_before_network_call():
    def unexpected_opener(*_args, **_kwargs):
        pytest.fail("invalid requests must not reach NASA")

    client = FirmsClient("test-map-key", opener=unexpected_opener)

    with pytest.raises(ValueError, match="1 to 5"):
        client.fetch_area(
            FirmsSource.MODIS_NRT,
            BoundingBox(west=-1, south=-1, east=1, north=1),
            days=6,
        )


def test_client_rejects_non_iso_date_and_response_size_overflow():
    client = FirmsClient(
        "test-map-key",
        retries=0,
        opener=lambda _request, timeout: FakeResponse(SYNTHETIC_CSV),
        max_response_bytes=10,
    )
    bbox = BoundingBox(west=-1, south=-1, east=1, north=1)

    with pytest.raises(ValueError, match="YYYY-MM-DD"):
        client.fetch_area(FirmsSource.MODIS_NRT, bbox, start_date="20261129")
    with pytest.raises(FirmsApiError, match="size limit"):
        client.fetch_area(FirmsSource.MODIS_NRT, bbox)


def test_client_retries_transient_network_failure():
    calls = []
    delays = []

    def opener(request, timeout):
        calls.append(request)
        if len(calls) == 1:
            raise urllib.error.URLError("temporary outage")
        return FakeResponse(SYNTHETIC_CSV)

    client = FirmsClient(
        "test-map-key",
        retries=1,
        opener=opener,
        sleep=delays.append,
    )
    result = client.fetch_area(
        FirmsSource.VIIRS_SNPP_NRT,
        BoundingBox(west=-123, south=37, east=-120, north=39),
    )

    assert len(calls) == 2
    assert delays == [0.25]
    assert len(result.observations) == 4


def test_client_errors_do_not_include_map_key():
    key = "do-not-leak-this-map-key"

    def opener(_request, timeout):
        assert timeout == 15
        raise urllib.error.HTTPError(
            url=f"https://example.invalid/{key}",
            code=403,
            msg="forbidden",
            hdrs=None,
            fp=None,
        )

    client = FirmsClient(key, retries=0, opener=opener)
    with pytest.raises(FirmsApiError) as error:
        client.fetch_area(
            FirmsSource.MODIS_NRT,
            BoundingBox(west=-1, south=-1, east=1, north=1),
        )

    assert "HTTP 403" in str(error.value)
    assert key not in str(error.value)
