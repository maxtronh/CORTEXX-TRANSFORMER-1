from __future__ import annotations

import json
import sqlite3
from datetime import date, datetime
from pathlib import Path
from threading import RLock

from .models import (
    BoundingBox,
    ConfidenceLevel,
    FireObservation,
    FirmsQueryResult,
    FirmsSource,
)

SCHEMA_VERSION = 1


class SQLiteQueryStore:
    """Persist FIRMS query snapshots and their normalized observations."""

    def __init__(self, path: str | Path) -> None:
        self.path = str(path)
        if self.path != ":memory:":
            Path(self.path).expanduser().parent.mkdir(parents=True, exist_ok=True)
            self.path = str(Path(self.path).expanduser())
        self._lock = RLock()
        self._connection = sqlite3.connect(
            self.path,
            check_same_thread=False,
            timeout=5,
        )
        self._connection.row_factory = sqlite3.Row
        self._connection.execute("PRAGMA foreign_keys = ON")
        self._initialize()

    def _initialize(self) -> None:
        with self._lock, self._connection:
            self._connection.execute("BEGIN IMMEDIATE")
            version = self._connection.execute("PRAGMA user_version").fetchone()[0]
            if version > SCHEMA_VERSION:
                raise RuntimeError(
                    f"Database schema version {version} is newer than supported "
                    f"version {SCHEMA_VERSION}"
                )
            if version == 0:
                self._connection.execute(
                    """
                    CREATE TABLE query_runs (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        source TEXT NOT NULL,
                        west REAL NOT NULL,
                        south REAL NOT NULL,
                        east REAL NOT NULL,
                        north REAL NOT NULL,
                        days INTEGER NOT NULL CHECK (days BETWEEN 1 AND 5),
                        start_date TEXT,
                        retrieved_at TEXT NOT NULL,
                        rejected_rows INTEGER NOT NULL,
                        duplicate_rows INTEGER NOT NULL,
                        rejection_reasons_json TEXT NOT NULL,
                        cache_hit INTEGER NOT NULL CHECK (cache_hit IN (0, 1))
                    )
                    """
                )
                self._connection.execute(
                    """
                    CREATE TABLE observations (
                        query_id INTEGER NOT NULL REFERENCES query_runs(id)
                            ON DELETE CASCADE,
                        position INTEGER NOT NULL,
                        latitude REAL NOT NULL,
                        longitude REAL NOT NULL,
                        acquired_at TEXT NOT NULL,
                        source TEXT NOT NULL,
                        satellite TEXT NOT NULL,
                        instrument TEXT NOT NULL,
                        confidence_raw TEXT,
                        confidence_level TEXT,
                        frp_mw REAL,
                        bright_ti4_k REAL,
                        bright_ti5_k REAL,
                        bright_t31_k REAL,
                        scan_km REAL,
                        track_km REAL,
                        daynight TEXT,
                        version TEXT,
                        raw_json TEXT NOT NULL,
                        PRIMARY KEY (query_id, position)
                    )
                    """
                )
                self._connection.execute(
                    "CREATE INDEX observations_query_time_idx "
                    "ON observations (query_id, acquired_at)"
                )
                self._connection.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")

    def save_latest(self, result: FirmsQueryResult) -> None:
        with self._lock, self._connection:
            cursor = self._connection.execute(
                """
                INSERT INTO query_runs (
                    source, west, south, east, north, days, start_date,
                    retrieved_at, rejected_rows, duplicate_rows,
                    rejection_reasons_json, cache_hit
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    result.source.value,
                    result.bbox.west,
                    result.bbox.south,
                    result.bbox.east,
                    result.bbox.north,
                    result.days,
                    result.start_date.isoformat() if result.start_date else None,
                    result.retrieved_at.isoformat(),
                    result.rejected_rows,
                    result.duplicate_rows,
                    json.dumps(dict(result.rejection_reasons), sort_keys=True),
                    int(result.cache_hit),
                ),
            )
            query_id = cursor.lastrowid
            if query_id is None:
                raise RuntimeError("SQLite did not return an ID for the saved query")

            self._connection.executemany(
                """
                INSERT INTO observations (
                    query_id, position, latitude, longitude, acquired_at, source,
                    satellite, instrument, confidence_raw, confidence_level, frp_mw,
                    bright_ti4_k, bright_ti5_k, bright_t31_k, scan_km, track_km,
                    daynight, version, raw_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        query_id,
                        position,
                        observation.latitude,
                        observation.longitude,
                        observation.acquired_at.isoformat(),
                        observation.source.value,
                        observation.satellite,
                        observation.instrument,
                        observation.confidence_raw,
                        (
                            observation.confidence_level.value
                            if observation.confidence_level is not None
                            else None
                        ),
                        observation.frp_mw,
                        observation.bright_ti4_k,
                        observation.bright_ti5_k,
                        observation.bright_t31_k,
                        observation.scan_km,
                        observation.track_km,
                        observation.daynight,
                        observation.version,
                        json.dumps(dict(observation.raw), sort_keys=True),
                    )
                    for position, observation in enumerate(result.observations)
                ],
            )

    def load_latest(self) -> FirmsQueryResult | None:
        with self._lock:
            query = self._connection.execute(
                "SELECT * FROM query_runs ORDER BY id DESC LIMIT 1"
            ).fetchone()
            if query is None:
                return None
            observations = self._connection.execute(
                "SELECT * FROM observations WHERE query_id = ? ORDER BY position",
                (query["id"],),
            ).fetchall()

        return FirmsQueryResult(
            source=FirmsSource(query["source"]),
            bbox=BoundingBox(
                west=query["west"],
                south=query["south"],
                east=query["east"],
                north=query["north"],
            ),
            days=query["days"],
            start_date=(
                date.fromisoformat(query["start_date"])
                if query["start_date"] is not None
                else None
            ),
            retrieved_at=datetime.fromisoformat(query["retrieved_at"]),
            observations=tuple(_observation_from_row(row) for row in observations),
            rejected_rows=query["rejected_rows"],
            duplicate_rows=query["duplicate_rows"],
            rejection_reasons=json.loads(query["rejection_reasons_json"]),
            cache_hit=bool(query["cache_hit"]),
        )

    def close(self) -> None:
        with self._lock:
            self._connection.close()


def _observation_from_row(row: sqlite3.Row) -> FireObservation:
    confidence_raw = row["confidence_raw"]
    confidence_level = row["confidence_level"]
    return FireObservation(
        latitude=row["latitude"],
        longitude=row["longitude"],
        acquired_at=datetime.fromisoformat(row["acquired_at"]),
        source=FirmsSource(row["source"]),
        satellite=row["satellite"],
        instrument=row["instrument"],
        confidence_raw=confidence_raw,
        confidence_level=(
            ConfidenceLevel(confidence_level) if confidence_level is not None else None
        ),
        frp_mw=row["frp_mw"],
        bright_ti4_k=row["bright_ti4_k"],
        bright_ti5_k=row["bright_ti5_k"],
        bright_t31_k=row["bright_t31_k"],
        scan_km=row["scan_km"],
        track_km=row["track_km"],
        daynight=row["daynight"],
        version=row["version"],
        raw=json.loads(row["raw_json"]),
    )
