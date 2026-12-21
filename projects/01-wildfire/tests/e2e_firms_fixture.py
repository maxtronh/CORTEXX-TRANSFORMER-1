"""Local-only browser test provider. No upstream NASA requests."""
from datetime import UTC, datetime

from wildfire_intelligence.api import create_app
from wildfire_intelligence.firms import FirmsApiError
from wildfire_intelligence.map_coverage import load_map_coverage
from wildfire_intelligence.models import (
    BoundingBox,
    ConfidenceLevel,
    FireObservation,
    FirmsQueryResult,
    FirmsSource,
)


class FixtureFirms:
    def fetch_area(self, source, bbox, *, days, start_date):
        assert source is FirmsSource.VIIRS_NOAA20_NRT and days == 1 and start_date is None
        presets = load_map_coverage().countries
        scene = next((s for s in presets if bbox == BoundingBox(*s.bounds)), None)
        assert scene is not None
        if scene.code == "BR":
            raise FirmsApiError("internal fake upstream message")
        observations = ()
        if scene.code != "US":
            observations = (FireObservation(
                latitude=(bbox.south + bbox.north) / 2,
                longitude=(bbox.west + bbox.east) / 2,
                acquired_at=datetime(2026, 12, 21, 4, 15, tzinfo=UTC),
                source=source, satellite="NOAA-20", instrument="VIIRS",
                confidence_raw="h", confidence_level=ConfidenceLevel.HIGH, frp_mw=21.5,
            ),)
        return FirmsQueryResult(
            source=source, bbox=bbox, days=days, start_date=start_date,
            retrieved_at=datetime(2026, 12, 21, 5, tzinfo=UTC), observations=observations,
            rejected_rows=0, duplicate_rows=0, rejection_reasons={},
        )


app = create_app(map_key="", firms_client=FixtureFirms(), db_path=":memory:")
