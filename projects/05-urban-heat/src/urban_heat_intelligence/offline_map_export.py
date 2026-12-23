"""Export only the built-in synthetic Nagpur run for the offline map."""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from .api import run_urban_heat_pipeline
from .schemas import UrbanHeatAnalysisRequest


def main() -> None:
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--output", required=True, type=Path)
    args = cli.parse_args()
    result = run_urban_heat_pipeline(UrbanHeatAnalysisRequest())
    if result.provenance.data_mode != "synthetic_fixture":
        raise RuntimeError("Offline export accepts only the built-in synthetic fixture")
    cells = [
        {
            "id": cell.cell_id, "lat": cell.lat, "lon": cell.lon,
            "zone": cell.zone, "mean_lst_c": cell.mean_lst_c,
            "mean_uhi_delta_c": cell.mean_uhi_delta_c,
            "valid_scenes": cell.valid_scenes,
            "hotspot": cell.is_persistent_hotspot,
        }
        for cell in result.cell_summaries
    ]
    packet = {
        "version": 1, "data_mode": "synthetic_fixture",
        "study": result.study_area_name, "units": {"lst": "°C", "anomaly": "°C difference"},
        "cells": cells,
    }
    # Refuse to overwrite a prior report.
    with args.output.open("x", encoding="utf-8") as out:
        json.dump(packet, out, ensure_ascii=False, indent=2, allow_nan=False)
        out.write("\n")


if __name__ == "__main__":
    main()
