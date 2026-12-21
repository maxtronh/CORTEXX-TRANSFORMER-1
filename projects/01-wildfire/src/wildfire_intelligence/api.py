from __future__ import annotations

import csv
import io
import json
import os
import threading
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field
from starlette.staticfiles import StaticFiles

from .analysis import cluster_observations, filter_observations, summarize_observations
from .firms import FirmsApiError, FirmsClient
from .map_coverage import MapCoverage, load_map_coverage
from .models import (
    BoundingBox,
    ConfidenceLevel,
    FireObservation,
    FirmsQueryResult,
    FirmsSource,
)
from .storage import SQLiteQueryStore


class RefreshRequest(BaseModel):
    source: FirmsSource
    west: float = Field(ge=-180, le=180)
    south: float = Field(ge=-90, le=90)
    east: float = Field(ge=-180, le=180)
    north: float = Field(ge=-90, le=90)
    days: int = Field(default=1, ge=1, le=5)
    start_date: date | None = None


def create_app(
    *,
    map_key: str | None = None,
    firms_client: FirmsClient | None = None,
    db_path: str | Path | None = None,
) -> FastAPI:
    configured_key = map_key if map_key is not None else os.getenv("FIRMS_MAP_KEY")
    client = firms_client
    if client is None and configured_key and configured_key.strip():
        client = FirmsClient(configured_key)
    storage_path = (
        db_path if db_path is not None else os.getenv("WILDFIRE_DB_PATH") or ":memory:"
    )
    query_store = SQLiteQueryStore(storage_path)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            query_store.close()

    app = FastAPI(
        title="NASA 20X Wildfire Intelligence API",
        version="0.1.0",
        description=(
            "Active-fire observations and descriptive spatial analysis. "
            "Hotspots are observations, not confirmed fire perimeters or forecasts."
        ),
        lifespan=lifespan,
    )
    origins = [
        origin.strip()
        for origin in os.getenv(
            "WILDFIRE_CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
        ).split(",")
        if origin.strip()
    ]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )
    app.state.firms_client = client
    app.state.query_store = query_store
    app.state.query_result = query_store.load_latest()
    app.state.result_lock = threading.RLock()

    @app.get("/api/v1/map-coverage")
    def map_coverage() -> MapCoverage:
        """Return verified historical regional presets, not nationwide live coverage."""
        return load_map_coverage()

    @app.get("/health")
    def health() -> dict[str, Any]:
        with app.state.result_lock:
            loaded = app.state.query_result is not None
        return {
            "status": "ok",
            "firms_map_key_configured": app.state.firms_client is not None,
            "observations_loaded": loaded,
        }

    @app.post("/api/v1/fires/refresh")
    def refresh_fires(request: RefreshRequest) -> dict[str, Any]:
        if app.state.firms_client is None:
            raise HTTPException(
                status_code=503,
                detail="FIRMS_MAP_KEY is not configured on the backend.",
            )
        try:
            bbox = BoundingBox(
                west=request.west,
                south=request.south,
                east=request.east,
                north=request.north,
            )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None
        try:
            result = app.state.firms_client.fetch_area(
                request.source,
                bbox,
                days=request.days,
                start_date=request.start_date,
            )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None
        except FirmsApiError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from None
        app.state.query_store.save_latest(result)
        with app.state.result_lock:
            app.state.query_result = result
        return _query_metadata(result)

    @app.post("/api/v1/fires/live/{country_code}")
    def live_fires(country_code: str) -> dict[str, Any]:
        code = country_code.upper()
        scene = next((item for item in load_map_coverage().countries if item.code == code), None)
        if scene is None:
            raise HTTPException(status_code=404, detail="Unknown wildfire country preset.")
        firms_client = app.state.firms_client
        if firms_client is None:
            raise HTTPException(status_code=503, detail="FIRMS_MAP_KEY is not configured.")
        west, south, east, north = scene.bounds
        bbox = BoundingBox(west=west, south=south, east=east, north=north)
        try:
            result = firms_client.fetch_area(
                FirmsSource.VIIRS_NOAA20_NRT, bbox, days=1, start_date=None
            )
        except FirmsApiError:
            raise HTTPException(
                status_code=502, detail="NASA FIRMS observations could not be retrieved."
            ) from None
        observations = tuple(
            point for point in result.observations
            if west <= point.longitude <= east and south <= point.latitude <= north
        )
        return _feature_collection(observations, result)

    @app.get("/api/v1/fires")
    def get_fires(
        confidence: ConfidenceLevel | None = None,
        start_date: date | None = None,
        end_date: date | None = None,
    ) -> dict[str, Any]:
        result = _require_result(app)
        observations = _select(result, confidence, start_date, end_date)
        return _feature_collection(observations, result)

    @app.get("/api/v1/fires/summary")
    def get_summary(
        confidence: ConfidenceLevel | None = None,
        start_date: date | None = None,
        end_date: date | None = None,
    ) -> dict[str, Any]:
        result = _require_result(app)
        observations = _select(result, confidence, start_date, end_date)
        return {
            **summarize_observations(observations),
            "query": _query_metadata(result),
        }

    @app.get("/api/v1/fires/timeline")
    def get_timeline(
        confidence: ConfidenceLevel | None = None,
        start_date: date | None = None,
        end_date: date | None = None,
    ) -> dict[str, Any]:
        result = _require_result(app)
        observations = _select(result, confidence, start_date, end_date)
        daily_counts = summarize_observations(observations)["daily_counts"]
        return {
            "unit": "satellite observations per UTC acquisition date",
            "observations": [
                {"date": day, "count": count} for day, count in daily_counts.items()
            ],
            "query": _query_metadata(result),
        }

    @app.get("/api/v1/fires/clusters")
    def get_clusters(
        confidence: ConfidenceLevel | None = None,
        start_date: date | None = None,
        end_date: date | None = None,
        radius_km: float = Query(default=5, gt=0, le=500),
        min_samples: int = Query(default=3, ge=1, le=100),
    ) -> dict[str, Any]:
        result = _require_result(app)
        observations = _select(result, confidence, start_date, end_date)
        clusters, noise_count = cluster_observations(
            observations,
            radius_km=radius_km,
            min_samples=min_samples,
        )
        return {
            "method": "DBSCAN with haversine distance",
            "radius_km": radius_km,
            "min_samples": min_samples,
            "cluster_count": len(clusters),
            "noise_observation_count": noise_count,
            "clusters": [
                {
                    "cluster_id": cluster.cluster_id,
                    "observation_count": cluster.observation_count,
                    "center": {
                        "latitude": cluster.center_latitude,
                        "longitude": cluster.center_longitude,
                    },
                    "first_observed_at": _iso_utc(cluster.first_observed_at),
                    "last_observed_at": _iso_utc(cluster.last_observed_at),
                    "mean_frp_mw": cluster.mean_frp_mw,
                    "max_frp_mw": cluster.max_frp_mw,
                }
                for cluster in clusters
            ],
            "disclaimer": (
                "Clusters group nearby satellite observations; they are not verified "
                "fire incidents or fire perimeters."
            ),
            "query": _query_metadata(result),
        }

    @app.get("/api/v1/burned-area")
    def get_burned_area() -> dict[str, str]:
        raise HTTPException(
            status_code=501,
            detail="MODIS MCD64A1 burned-area ingestion is not implemented yet.",
        )

    @app.get("/api/v1/export/geojson")
    def export_geojson(
        confidence: ConfidenceLevel | None = None,
        start_date: date | None = None,
        end_date: date | None = None,
    ) -> Response:
        result = _require_result(app)
        observations = _select(result, confidence, start_date, end_date)
        content = json.dumps(_feature_collection(observations, result), separators=(",", ":"))
        return Response(
            content=content,
            media_type="application/geo+json",
            headers={"Content-Disposition": 'attachment; filename="firms-observations.geojson"'},
        )

    @app.get("/api/v1/export/csv")
    def export_csv(
        confidence: ConfidenceLevel | None = None,
        start_date: date | None = None,
        end_date: date | None = None,
    ) -> Response:
        result = _require_result(app)
        observations = _select(result, confidence, start_date, end_date)
        output = io.StringIO(newline="")
        fields = [
            "latitude",
            "longitude",
            "acquired_at_utc",
            "source",
            "satellite",
            "instrument",
            "confidence_raw",
            "confidence_level",
            "frp_mw",
            "bright_ti4_k",
            "bright_ti5_k",
            "bright_t31_k",
            "scan_km",
            "track_km",
            "daynight",
            "version",
            "raw_source_fields",
        ]
        writer = csv.DictWriter(output, fieldnames=fields)
        writer.writeheader()
        for observation in observations:
            writer.writerow(_csv_row(observation))
        return Response(
            content=output.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="firms-observations.csv"'},
        )

    static_dir = Path(__file__).with_name("static")

    @app.get("/platform", include_in_schema=False)
    def platform() -> FileResponse:
        return FileResponse(static_dir / "platform.html", media_type="text/html")

    app.mount("/", StaticFiles(directory=static_dir, html=True), name="dashboard")

    return app


def _require_result(app: FastAPI) -> FirmsQueryResult:
    with app.state.result_lock:
        result = app.state.query_result
    if result is None:
        raise HTTPException(
            status_code=409,
            detail="No FIRMS observations loaded; submit a refresh query first.",
        )
    return result


def _select(
    result: FirmsQueryResult,
    confidence: ConfidenceLevel | None,
    start_date: date | None,
    end_date: date | None,
) -> tuple[FireObservation, ...]:
    if start_date is not None and end_date is not None and start_date > end_date:
        raise HTTPException(
            status_code=422,
            detail="start_date must be earlier than or equal to end_date.",
        )
    start = datetime.combine(start_date, datetime.min.time(), tzinfo=UTC) if start_date else None
    end = datetime.combine(end_date, datetime.max.time(), tzinfo=UTC) if end_date else None
    return filter_observations(
        result.observations,
        confidence=confidence,
        start_date=start,
        end_date=end,
    )


def _feature_collection(
    observations: tuple[FireObservation, ...],
    result: FirmsQueryResult,
) -> dict[str, Any]:
    features = []
    for observation in observations:
        features.append(
            {
                "type": "Feature",
                "geometry": {
                    "type": "Point",
                    "coordinates": [observation.longitude, observation.latitude],
                },
                "properties": {
                    "acquired_at_utc": _iso_utc(observation.acquired_at),
                    "source": observation.source.value,
                    "satellite": observation.satellite,
                    "instrument": observation.instrument,
                    "confidence_raw": observation.confidence_raw,
                    "confidence_level": (
                        observation.confidence_level.value
                        if observation.confidence_level is not None
                        else None
                    ),
                    "frp_mw": observation.frp_mw,
                    "bright_ti4_k": observation.bright_ti4_k,
                    "bright_ti5_k": observation.bright_ti5_k,
                    "bright_t31_k": observation.bright_t31_k,
                    "daynight": observation.daynight,
                    "version": observation.version,
                },
            }
        )
    return {
        "type": "FeatureCollection",
        "features": features,
        "metadata": _query_metadata(result),
        "scientific_note": (
            "Each point is a satellite active-fire observation, not a confirmed fire perimeter."
        ),
    }


def _query_metadata(result: FirmsQueryResult) -> dict[str, Any]:
    return {
        "source": result.source.value,
        "bbox": {
            "west": result.bbox.west,
            "south": result.bbox.south,
            "east": result.bbox.east,
            "north": result.bbox.north,
        },
        "days": result.days,
        "start_date": result.start_date.isoformat() if result.start_date else None,
        "retrieved_at_utc": _iso_utc(result.retrieved_at),
        "observation_count": len(result.observations),
        "rejected_rows": result.rejected_rows,
        "duplicate_rows": result.duplicate_rows,
        "rejection_reasons": dict(result.rejection_reasons),
        "cache_hit": result.cache_hit,
    }


def _csv_row(observation: FireObservation) -> dict[str, Any]:
    return {
        "latitude": observation.latitude,
        "longitude": observation.longitude,
        "acquired_at_utc": _iso_utc(observation.acquired_at),
        "source": observation.source.value,
        "satellite": observation.satellite,
        "instrument": observation.instrument,
        "confidence_raw": observation.confidence_raw,
        "confidence_level": (
            observation.confidence_level.value
            if observation.confidence_level is not None
            else None
        ),
        "frp_mw": observation.frp_mw,
        "bright_ti4_k": observation.bright_ti4_k,
        "bright_ti5_k": observation.bright_ti5_k,
        "bright_t31_k": observation.bright_t31_k,
        "scan_km": observation.scan_km,
        "track_km": observation.track_km,
        "daynight": observation.daynight,
        "version": observation.version,
        "raw_source_fields": json.dumps(dict(observation.raw), sort_keys=True),
    }


def _iso_utc(value: datetime) -> str:
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


app = create_app()
