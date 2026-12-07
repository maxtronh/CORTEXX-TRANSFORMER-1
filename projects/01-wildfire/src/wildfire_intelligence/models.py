from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import date, datetime
from enum import StrEnum
from math import isfinite


class FirmsSource(StrEnum):
    MODIS_NRT = "MODIS_NRT"
    MODIS_SP = "MODIS_SP"
    VIIRS_NOAA20_NRT = "VIIRS_NOAA20_NRT"
    VIIRS_NOAA20_SP = "VIIRS_NOAA20_SP"
    VIIRS_NOAA21_NRT = "VIIRS_NOAA21_NRT"
    VIIRS_NOAA21_SP = "VIIRS_NOAA21_SP"
    VIIRS_SNPP_NRT = "VIIRS_SNPP_NRT"
    VIIRS_SNPP_SP = "VIIRS_SNPP_SP"


class ConfidenceLevel(StrEnum):
    LOW = "low"
    NOMINAL = "nominal"
    HIGH = "high"


@dataclass(frozen=True)
class BoundingBox:
    west: float
    south: float
    east: float
    north: float

    def __post_init__(self) -> None:
        values = (self.west, self.south, self.east, self.north)
        if any(
            isinstance(value, bool)
            or not isinstance(value, (int, float))
            or not isfinite(value)
            for value in values
        ):
            raise ValueError("bounding-box coordinates must be finite numbers")
        if not -180 <= self.west < self.east <= 180:
            raise ValueError("longitude bounds must satisfy -180 <= west < east <= 180")
        if not -90 <= self.south < self.north <= 90:
            raise ValueError("latitude bounds must satisfy -90 <= south < north <= 90")

    def to_api_path(self) -> str:
        return ",".join(_format_coordinate(value) for value in (
            self.west,
            self.south,
            self.east,
            self.north,
        ))

    def contains(self, latitude: float, longitude: float) -> bool:
        return (
            self.south <= latitude <= self.north
            and self.west <= longitude <= self.east
        )


@dataclass(frozen=True)
class FireObservation:
    latitude: float
    longitude: float
    acquired_at: datetime
    source: FirmsSource
    satellite: str
    instrument: str
    confidence_raw: str | None = None
    confidence_level: ConfidenceLevel | None = None
    frp_mw: float | None = None
    bright_ti4_k: float | None = None
    bright_ti5_k: float | None = None
    bright_t31_k: float | None = None
    scan_km: float | None = None
    track_km: float | None = None
    daynight: str | None = None
    version: str | None = None
    raw: Mapping[str, str] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if not isfinite(self.latitude) or not -90 <= self.latitude <= 90:
            raise ValueError("latitude must be finite and between -90 and 90")
        if not isfinite(self.longitude) or not -180 <= self.longitude <= 180:
            raise ValueError("longitude must be finite and between -180 and 180")
        if self.acquired_at.tzinfo is None or self.acquired_at.utcoffset() is None:
            raise ValueError("acquired_at must be timezone-aware")
        if self.acquired_at.utcoffset().total_seconds() != 0:
            raise ValueError("acquired_at must be in UTC")
        if not isinstance(self.source, FirmsSource):
            raise ValueError("source must be a supported FIRMS source")


@dataclass(frozen=True)
class ParseResult:
    observations: tuple[FireObservation, ...]
    rejected_rows: int
    duplicate_rows: int
    rejection_reasons: Mapping[str, int]


@dataclass(frozen=True)
class FirmsQueryResult:
    source: FirmsSource
    bbox: BoundingBox
    days: int
    start_date: date | None
    retrieved_at: datetime
    observations: tuple[FireObservation, ...]
    rejected_rows: int
    duplicate_rows: int
    rejection_reasons: Mapping[str, int]
    cache_hit: bool = False


def _format_coordinate(value: float) -> str:
    text = f"{value:.8f}".rstrip("0").rstrip(".")
    return "0" if text == "-0" else text
