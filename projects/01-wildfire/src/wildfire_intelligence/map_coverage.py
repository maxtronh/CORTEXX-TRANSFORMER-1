from datetime import date
from functools import cache
from importlib.resources import files
from math import isfinite
from typing import Self

from pydantic import BaseModel, ConfigDict, Field, model_validator


class CountryCoverage(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    code: str = Field(pattern=r"^[A-Z]{2}$")
    name: str = Field(min_length=1)
    scene_name: str | None = Field(default=None, min_length=1)
    bounds: tuple[float, float, float, float]
    size: tuple[int, int] | None = None
    verified_date: date = Field(description="Date requested for the verified historical sample")

    @model_validator(mode="after")
    def validate_bounds(self) -> Self:
        west, south, east, north = self.bounds
        if not all(map(isfinite, self.bounds)) or not (
            -180 <= west < east <= 180 and -90 <= south < north <= 90
        ):
            raise ValueError("bounds must be a valid, non-antimeridian west/south/east/north box")
        if self.size is not None and not all(128 <= pixels <= 1024 for pixels in self.size):
            raise ValueError("sample width and height must be 128–1024 pixels")
        return self


class MapCoverage(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    countries: tuple[CountryCoverage, ...]
    imagery_layer: str = Field(min_length=1)
    hotspot_layer: str = Field(min_length=1)

    @model_validator(mode="after")
    def validate_countries(self) -> Self:
        codes = [country.code for country in self.countries]
        if not codes or codes[0] != "IN":
            raise ValueError("India must be the first verified scene")
        if len(codes) != len(set(codes)):
            raise ValueError("country codes must be unique")
        return self


@cache
def load_map_coverage() -> MapCoverage:
    fixture = files("wildfire_intelligence") / "static" / "map-coverage.json"
    return MapCoverage.model_validate_json(fixture.read_bytes())
