from datetime import UTC, date, datetime

from fastapi.testclient import TestClient

from wildfire_intelligence.api import create_app
from wildfire_intelligence.models import (
    BoundingBox,
    ConfidenceLevel,
    FireObservation,
    FirmsQueryResult,
    FirmsSource,
)


def make_result() -> FirmsQueryResult:
    observations = (
        FireObservation(
            latitude=38.5,
            longitude=-120.5,
            acquired_at=datetime(2026, 11, 29, 10, 30, tzinfo=UTC),
            source=FirmsSource.VIIRS_NOAA20_NRT,
            satellite="NOAA-20",
            instrument="VIIRS",
            confidence_raw="h",
            confidence_level=ConfidenceLevel.HIGH,
            frp_mw=12.4,
            raw={"confidence": "h"},
        ),
        FireObservation(
            latitude=39,
            longitude=-120,
            acquired_at=datetime(2026, 11, 29, 11, 30, tzinfo=UTC),
            source=FirmsSource.VIIRS_NOAA20_NRT,
            satellite="NOAA-20",
            instrument="VIIRS",
            confidence_raw="l",
            confidence_level=ConfidenceLevel.LOW,
            frp_mw=4.2,
        ),
    )
    return FirmsQueryResult(
        source=FirmsSource.VIIRS_NOAA20_NRT,
        bbox=BoundingBox(west=-123, south=37, east=-119, north=40),
        days=1,
        start_date=date(2026, 11, 29),
        retrieved_at=datetime(2026, 11, 30, tzinfo=UTC),
        observations=observations,
        rejected_rows=0,
        duplicate_rows=0,
        rejection_reasons={},
    )


class StubFirmsClient:
    def fetch_area(self, source, bbox, *, days, start_date):
        assert source is FirmsSource.VIIRS_NOAA20_NRT
        assert bbox == BoundingBox(west=-123, south=37, east=-119, north=40)
        assert days == 1
        assert start_date == date(2026, 11, 29)
        return make_result()


def test_refresh_then_fire_queries_and_exports():
    client = TestClient(
        create_app(
            map_key="test-key",
            firms_client=StubFirmsClient(),
        )
    )
    body = {
        "source": "VIIRS_NOAA20_NRT",
        "west": -123,
        "south": 37,
        "east": -119,
        "north": 40,
        "days": 1,
        "start_date": "2026-11-29",
    }

    refresh = client.post("/api/v1/fires/refresh", json=body)
    fires = client.get("/api/v1/fires?confidence=high")
    summary = client.get("/api/v1/fires/summary")
    timeline = client.get("/api/v1/fires/timeline")
    clusters = client.get(
        "/api/v1/fires/clusters?radius_km=100&min_samples=1"
    )
    csv_export = client.get("/api/v1/export/csv")
    geojson_export = client.get("/api/v1/export/geojson")

    assert refresh.status_code == 200
    assert refresh.json()["observation_count"] == 2
    assert len(fires.json()["features"]) == 1
    assert summary.json()["confidence_counts"] == {"high": 1, "low": 1}
    assert timeline.json()["observations"] == [{"date": "2026-11-29", "count": 2}]
    assert clusters.json()["cluster_count"] == 1
    assert "latitude,longitude,acquired_at_utc" in csv_export.text
    assert geojson_export.headers["content-type"].startswith("application/geo+json")
    assert "not a confirmed fire perimeter" in geojson_export.text


def test_refresh_result_is_restored_after_app_restart(tmp_path):
    database = tmp_path / "wildfire.sqlite3"
    body = {
        "source": "VIIRS_NOAA20_NRT",
        "west": -123,
        "south": 37,
        "east": -119,
        "north": 40,
        "days": 1,
        "start_date": "2026-11-29",
    }

    with TestClient(
        create_app(firms_client=StubFirmsClient(), db_path=database)
    ) as first_app:
        refresh = first_app.post("/api/v1/fires/refresh", json=body)
        assert refresh.status_code == 200
        assert refresh.json()["observation_count"] == 2

    with TestClient(create_app(db_path=database)) as restarted_app:
        assert restarted_app.get("/health").json()["observations_loaded"] is True
        restored_fires = restarted_app.get("/api/v1/fires")
        assert restored_fires.status_code == 200
        assert len(restored_fires.json()["features"]) == 2


def test_api_requires_refresh_and_key_configuration(monkeypatch):
    monkeypatch.delenv("FIRMS_MAP_KEY", raising=False)
    client = TestClient(create_app())

    assert client.get("/health").json()["firms_map_key_configured"] is False
    assert client.get("/api/v1/fires").status_code == 409
    response = client.post(
        "/api/v1/fires/refresh",
        json={
            "source": "VIIRS_NOAA20_NRT",
            "west": -123,
            "south": 37,
            "east": -119,
            "north": 40,
        },
    )
    assert response.status_code == 503
    assert "FIRMS_MAP_KEY" in response.json()["detail"]


def test_refresh_rejects_invalid_bounds():
    client = TestClient(
        create_app(map_key="test-key", firms_client=StubFirmsClient())
    )
    response = client.post(
        "/api/v1/fires/refresh",
        json={
            "source": "VIIRS_NOAA20_NRT",
            "west": -119,
            "south": 37,
            "east": -123,
            "north": 40,
        },
    )
    assert response.status_code == 422


def test_burned_area_endpoint_is_explicitly_not_implemented():
    client = TestClient(create_app())

    response = client.get("/api/v1/burned-area")

    assert response.status_code == 501
    assert "not implemented" in response.json()["detail"]


def test_dashboard_and_static_assets_are_served():
    client = TestClient(create_app())

    dashboard = client.get("/")
    script = client.get("/dashboard.js")
    stylesheet = client.get("/styles.css")

    assert dashboard.status_code == 200
    assert "CORTEXX | Wildfire Intelligence" in dashboard.text
    assert script.status_code == 200
    assert "MAP_KEY" in dashboard.text
    assert stylesheet.status_code == 200


def test_platform_and_replay_assets_are_served_without_firms_key(monkeypatch):
    monkeypatch.delenv("FIRMS_MAP_KEY", raising=False)

    with TestClient(create_app(map_key="", db_path=":memory:")) as client:
        platform = client.get("/platform")
        assert platform.status_code == 200
        assert platform.headers["content-type"].startswith("text/html")
        assert 'id="project-list"' in platform.text
        assert 'id="globe"' in platform.text

        for path, media_type in (
            ("/platform.css", "text/css"),
            ("/platform.js", "javascript"),
            ("/wildfire-globe.js", "javascript"),
        ):
            assert path in platform.text
            asset = client.get(path)
            assert asset.status_code == 200
            assert media_type in asset.headers["content-type"]

        assert 'href="/platform"' in client.get("/").text
        assert client.get("/health").json()["firms_map_key_configured"] is False
        assert client.get("/api/v1/fires").status_code == 409


def test_live_firms_is_country_scoped_and_does_not_replace_legacy_snapshot():
    from dataclasses import replace

    class LiveStub:
        def fetch_area(self, source, bbox, *, days, start_date):
            assert source is FirmsSource.VIIRS_NOAA20_NRT
            assert bbox == BoundingBox(west=68.1, south=6.7, east=97.5, north=37.1)
            assert days == 1 and start_date is None
            baseline = make_result()
            inside = replace(baseline.observations[0], longitude=79.1, latitude=21.1)
            outside = replace(baseline.observations[1], longitude=-120.0, latitude=38.0)
            return replace(baseline, bbox=bbox, start_date=None, observations=(inside, outside))

    with TestClient(create_app(firms_client=LiveStub(), db_path=":memory:")) as client:
        response = client.post("/api/v1/fires/live/in")
        assert response.status_code == 200
        data = response.json()
        assert data["type"] == "FeatureCollection"
        assert len(data["features"]) == 1
        assert data["features"][0]["geometry"]["coordinates"] == [79.1, 21.1]
        assert data["features"][0]["properties"]["acquired_at_utc"]
        assert data["metadata"]["retrieved_at_utc"]
        assert client.get("/api/v1/fires").status_code == 409


def test_live_firms_reports_missing_key_and_rejects_unknown_preset(monkeypatch):
    monkeypatch.delenv("FIRMS_MAP_KEY", raising=False)
    with TestClient(create_app(map_key="", db_path=":memory:")) as client:
        assert client.post("/api/v1/fires/live/ZZ").status_code == 404
        response = client.post("/api/v1/fires/live/IN")
        assert response.status_code == 503
        assert "FIRMS_MAP_KEY" in response.json()["detail"]


def test_live_firms_does_not_disclose_upstream_error():
    from wildfire_intelligence.firms import FirmsApiError

    class Fails:
        def fetch_area(self, *_args, **_kwargs):
            raise FirmsApiError("opaque upstream text")

    with TestClient(create_app(firms_client=Fails(), db_path=":memory:")) as client:
        response = client.post("/api/v1/fires/live/IN")
        assert response.status_code == 502
        assert "opaque upstream text" not in response.text
