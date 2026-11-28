from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator
from datetime import datetime


class SBDBRequest(BaseModel):
    """Request parameters for JPL SBDB API."""

    sstr: Optional[str] = Field(
        default=None,
        description="Object search string: designation in various forms or case-insensitive name"
    )
    spk: Optional[int] = Field(
        default=None,
        description="Object SPK-ID (e.g., 2000433)"
    )
    des: Optional[str] = Field(
        default=None,
        description="Object designation (e.g., '2015 AB', '141P', '73P-C', '1995 O1') or IAU number"
    )

    neo: Optional[int] = Field(
        default=None,
        ge=0,
        le=2,
        description="Limit to NEOs only: 0=all, 1=NEOs only, 2=NEOs or return list if no NEO match"
    )
    alt_des: bool = Field(default=False, description="Include alternate designations in object section output")
    alt_spk: bool = Field(default=False, description="Include alternate SPK-IDs in object section output")
    full_prec: bool = Field(default=False, description="Output data in full precision")
    soln_epoch: bool = Field(default=False, description="Output orbit data at JPL orbit-solution epoch")
    cd_epoch: bool = Field(default=False, description="Add calendar date/time formatted version of orbit epoch")
    cd_tp: bool = Field(default=False, description="Add calendar date/time formatted version of time-of-perihelion-passage")
    cov: Optional[Literal["mat", "vec", "src"]] = Field(default=None, description="Output orbital covariance")
    nv_fmt: Optional[str] = Field(default=None, description="Output format for not_valid_before and not_valid_after")
    phys_par: bool = Field(default=False, description="Include physical parameters in output")
    ca: bool = Field(default=False, description="Include close-approach data in output")
    sentry: bool = Field(default=False, description="Include Sentry impact risk data in output")
    discovery: bool = Field(default=False, description="Include discovery data in output")
    sat: bool = Field(default=False, description="Include satellite data in output")
    raw_citation: bool = Field(default=False, description="Return original LaTeX-like markup for citation field")

    @field_validator("sstr", "des", mode="before")
    @classmethod
    def strip_strings(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            return v.strip()
        return v

    def to_query_params(self) -> dict[str, Any]:
        """Convert to query parameters for HTTP request."""
        params = {}
        if self.sstr is not None:
            params["sstr"] = self.sstr
        if self.spk is not None:
            params["spk"] = str(self.spk)
        if self.des is not None:
            params["des"] = self.des
        if self.neo is not None:
            params["neo"] = str(self.neo)
        if self.alt_des:
            params["alt-des"] = "1"
        if self.alt_spk:
            params["alt-spk"] = "1"
        if self.full_prec:
            params["full-prec"] = "1"
        if self.soln_epoch:
            params["soln-epoch"] = "1"
        if self.cd_epoch:
            params["cd-epoch"] = "1"
        if self.cd_tp:
            params["cd-tp"] = "1"
        if self.cov is not None:
            params["cov"] = self.cov
        if self.nv_fmt is not None:
            params["nv-fmt"] = self.nv_fmt
        if self.phys_par:
            params["phys-par"] = "1"
        if self.ca:
            params["ca"] = "1"
        if self.sentry:
            params["sentry"] = "1"
        if self.discovery:
            params["discovery"] = "1"
        if self.sat:
            params["sat"] = "1"
        if self.raw_citation:
            params["raw-citation"] = "1"
        return params
"""Pydantic v2 models for JPL SBDB API request and response."""

from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator
from datetime import datetime