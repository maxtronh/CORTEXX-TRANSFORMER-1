from datetime import UTC, datetime, timedelta

from wildfire_intelligence.analysis import (
    cluster_observations,
    filter_observations,
    summarize_observations,
)
from wildfire_intelligence.models import ConfidenceLevel, FireObservation, FirmsSource


def observation(
    latitude: float,
    longitude: float,
    *,
    minute: int = 0,
    confidence: ConfidenceLevel = ConfidenceLevel.HIGH,
    frp: float | None = 10,
) -> FireObservation:
    return FireObservation(
        latitude=latitude,
        longitude=longitude,
        acquired_at=datetime(2026, 11, 29, tzinfo=UTC) + timedelta(minutes=minute),
        source=FirmsSource.VIIRS_NOAA20_NRT,
        satellite="NOAA-20",
        instrument="VIIRS",
        confidence_raw=confidence.value,
        confidence_level=confidence,
        frp_mw=frp,
    )


def test_haversine_clustering_counts_noise_and_summarizes_members():
    observations = [
        observation(38.5, -120.5, frp=10),
        observation(38.5002, -120.5001, minute=1, frp=20),
        observation(38.501, -120.499, minute=2, frp=None),
        observation(40, -121, minute=3),
    ]

    clusters, noise_count = cluster_observations(
        observations,
        radius_km=5,
        min_samples=3,
    )

    assert len(clusters) == 1
    assert clusters[0].observation_count == 3
    assert clusters[0].mean_frp_mw == 15
    assert noise_count == 1


def test_spherical_centroid_handles_cluster_across_antimeridian():
    clusters, noise_count = cluster_observations(
        [
            observation(10, 179.99),
            observation(10, -179.99, minute=1),
        ],
        radius_km=5,
        min_samples=2,
    )

    assert noise_count == 0
    assert len(clusters) == 1
    assert abs(clusters[0].center_longitude) > 179.9


def test_summary_and_filters_use_utc_observations_and_confidence():
    observations = [
        observation(38, -120, confidence=ConfidenceLevel.HIGH, frp=10),
        observation(39, -120, confidence=ConfidenceLevel.LOW, minute=60, frp=None),
    ]

    filtered = filter_observations(
        observations,
        confidence=ConfidenceLevel.HIGH,
        start_date=datetime(2026, 11, 29, tzinfo=UTC),
        end_date=datetime(2026, 11, 29, tzinfo=UTC),
    )
    summary = summarize_observations(filtered)

    assert len(filtered) == 1
    assert summary["observation_count"] == 1
    assert summary["confidence_counts"] == {"high": 1}
    assert summary["daily_counts"] == {"2026-11-29": 1}
    assert summary["mean_frp_mw"] == 10
