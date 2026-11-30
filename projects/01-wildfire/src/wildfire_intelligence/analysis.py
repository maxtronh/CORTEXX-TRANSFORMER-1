from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import datetime
from math import atan2, cos, radians, sin, sqrt
from statistics import fmean
from typing import Any

import numpy as np
from sklearn.cluster import DBSCAN

from .models import ConfidenceLevel, FireObservation

EARTH_RADIUS_KM = 6371.0088


@dataclass(frozen=True)
class ObservationCluster:
    cluster_id: str
    observation_count: int
    center_latitude: float
    center_longitude: float
    first_observed_at: datetime
    last_observed_at: datetime
    mean_frp_mw: float | None
    max_frp_mw: float | None


def summarize_observations(
    observations: list[FireObservation] | tuple[FireObservation, ...],
) -> dict[str, Any]:
    confidence_counts = Counter(
        observation.confidence_level.value
        if observation.confidence_level is not None
        else "unknown"
        for observation in observations
    )
    source_counts = Counter(observation.source.value for observation in observations)
    satellite_counts = Counter(observation.satellite for observation in observations)
    daily_counts = Counter(
        observation.acquired_at.date().isoformat() for observation in observations
    )
    frp_values = [
        observation.frp_mw
        for observation in observations
        if observation.frp_mw is not None
    ]
    return {
        "observation_count": len(observations),
        "confidence_counts": dict(sorted(confidence_counts.items())),
        "source_counts": dict(sorted(source_counts.items())),
        "satellite_counts": dict(sorted(satellite_counts.items())),
        "daily_counts": dict(sorted(daily_counts.items())),
        "frp_observation_count": len(frp_values),
        "mean_frp_mw": fmean(frp_values) if frp_values else None,
        "sum_of_detection_frp_mw": sum(frp_values) if frp_values else None,
    }


def cluster_observations(
    observations: list[FireObservation] | tuple[FireObservation, ...],
    *,
    radius_km: float = 5,
    min_samples: int = 3,
) -> tuple[tuple[ObservationCluster, ...], int]:
    if isinstance(radius_km, bool) or not isinstance(radius_km, (int, float)) or radius_km <= 0:
        raise ValueError("radius_km must be a positive number")
    if isinstance(min_samples, bool) or not isinstance(min_samples, int) or min_samples < 1:
        raise ValueError("min_samples must be a positive integer")
    if not observations:
        return (), 0

    coordinates = np.radians(
        [[observation.latitude, observation.longitude] for observation in observations]
    )
    labels = DBSCAN(
        eps=float(radius_km) / EARTH_RADIUS_KM,
        min_samples=min_samples,
        algorithm="ball_tree",
        metric="haversine",
    ).fit_predict(coordinates)

    members: dict[int, list[FireObservation]] = defaultdict(list)
    noise_count = 0
    for label, observation in zip(labels, observations, strict=True):
        if label == -1:
            noise_count += 1
        else:
            members[int(label)].append(observation)

    clusters = []
    for ordinal, label in enumerate(sorted(members), start=1):
        group = members[label]
        center_latitude, center_longitude = _spherical_centroid(group)
        frp_values = [item.frp_mw for item in group if item.frp_mw is not None]
        clusters.append(
            ObservationCluster(
                cluster_id=f"observation-cluster-{ordinal}",
                observation_count=len(group),
                center_latitude=center_latitude,
                center_longitude=center_longitude,
                first_observed_at=min(item.acquired_at for item in group),
                last_observed_at=max(item.acquired_at for item in group),
                mean_frp_mw=fmean(frp_values) if frp_values else None,
                max_frp_mw=max(frp_values) if frp_values else None,
            )
        )
    return tuple(clusters), noise_count


def filter_observations(
    observations: list[FireObservation] | tuple[FireObservation, ...],
    *,
    confidence: ConfidenceLevel | None = None,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
) -> tuple[FireObservation, ...]:
    if start_date is not None and end_date is not None and start_date > end_date:
        raise ValueError("start_date must be earlier than or equal to end_date")
    return tuple(
        observation
        for observation in observations
        if (confidence is None or observation.confidence_level is confidence)
        and (start_date is None or observation.acquired_at.date() >= start_date.date())
        and (end_date is None or observation.acquired_at.date() <= end_date.date())
    )


def _spherical_centroid(
    observations: list[FireObservation],
) -> tuple[float, float]:
    x_values = []
    y_values = []
    z_values = []
    for observation in observations:
        latitude = radians(observation.latitude)
        longitude = radians(observation.longitude)
        x_values.append(cos(latitude) * cos(longitude))
        y_values.append(cos(latitude) * sin(longitude))
        z_values.append(sin(latitude))
    x = fmean(x_values)
    y = fmean(y_values)
    z = fmean(z_values)
    longitude = atan2(y, x)
    latitude = atan2(z, sqrt(x * x + y * y))
    return np.degrees(latitude).item(), np.degrees(longitude).item()
