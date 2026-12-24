from datetime import date

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from wildfire_intelligence.api import create_app
from wildfire_intelligence.map_coverage import CountryCoverage, MapCoverage


def test_map_coverage_serves_packaged_historical_presets_without_a_key(monkeypatch):
    monkeypatch.delenv("FIRMS_MAP_KEY", raising=False)
    with TestClient(create_app(map_key="", db_path=":memory:")) as client:
        response = client.get("/api/v1/map-coverage")
        assert response.status_code == 200
        data = response.json()
        assert data["imagery_layer"] == "VIIRS_NOAA20_CorrectedReflectance_TrueColor"
        assert data["hotspot_layer"] == "VIIRS_NOAA20_Thermal_Anomalies_375m_All"
        coverage = MapCoverage.model_validate(data)
        assert coverage.countries[0].code == "IN"
        assert "US" in {country.code for country in coverage.countries}
        assert all(country.verified_date < date.today() for country in coverage.countries)
        assert client.get("/api/v1/fires").status_code == 409


@pytest.mark.parametrize("bounds", [(78, 28, 77, 30), (77, 28, 78, 28), (-181, 0, 0, 1)])
def test_coverage_rejects_invalid_bounds(bounds):
    with pytest.raises(ValidationError, match="west/south/east/north"):
        CountryCoverage(code="IN", name="India", bounds=bounds, verified_date=date(2024, 4, 29))
