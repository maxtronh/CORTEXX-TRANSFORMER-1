from datetime import UTC, date, datetime

from wildfire_intelligence.models import (
    BoundingBox,
    ConfidenceLevel,
    FireObservation,
    FirmsQueryResult,
    FirmsSource,
)
from wildfire_intelligence.storage import SQLiteQueryStore


def _query_result(
    observations: tuple[FireObservation, ...],
    *,
    retrieved_at: datetime = datetime(2026, 11, 30, tzinfo=UTC),
) -> FirmsQueryResult:
    return FirmsQueryResult(
        source=FirmsSource.VIIRS_NOAA20_NRT,
        bbox=BoundingBox(west=-123, south=37, east=-119, north=40),
        days=2,
        start_date=date(2026, 11, 29),
        retrieved_at=retrieved_at,
        observations=observations,
        rejected_rows=1,
        duplicate_rows=2,
        rejection_reasons={"invalid_acquisition_time": 1},
        cache_hit=True,
    )


def test_store_round_trips_observations_and_query_metadata(tmp_path):
    observation = FireObservation(
        latitude=38.5,
        longitude=-120.5,
        acquired_at=datetime(2026, 11, 29, 10, 30, tzinfo=UTC),
        source=FirmsSource.VIIRS_NOAA20_NRT,
        satellite="NOAA-20",
        instrument="VIIRS",
        confidence_raw="h",
        confidence_level=ConfidenceLevel.HIGH,
        frp_mw=12.4,
        bright_ti4_k=330.7,
        raw={"confidence": "h", "frp": "12.4"},
    )
    expected = _query_result((observation,))
    database = tmp_path / "observations.sqlite3"

    store = SQLiteQueryStore(database)
    store.save_latest(expected)
    store.close()

    reopened_store = SQLiteQueryStore(database)
    try:
        assert reopened_store.load_latest() == expected
    finally:
        reopened_store.close()


def test_store_preserves_successful_empty_query_separately_from_no_query(tmp_path):
    database = tmp_path / "empty.sqlite3"
    store = SQLiteQueryStore(database)
    assert store.load_latest() is None

    empty_result = _query_result(())
    store.save_latest(empty_result)
    store.close()

    reopened_store = SQLiteQueryStore(database)
    try:
        restored_result = reopened_store.load_latest()
        assert restored_result is not None
        assert restored_result.observations == ()
        assert restored_result == empty_result
    finally:
        reopened_store.close()
