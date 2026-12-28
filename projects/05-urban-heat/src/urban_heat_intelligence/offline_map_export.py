"""Deterministic file-only exports of the built-in Nagpur pilot."""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

from .connectors import load_nagpur_pilot_fixture
from .models import rank_persistent_hotspots
from .preprocessing import preprocess_scenes

DATES = ("2024-05-04", "2025-05-12", "2026-05-09")
LIMIT = 750_000


def packet(date: str = "all") -> dict:
    study, bbox, scenes, _ = load_nagpur_pilot_fixture()
    if (date not in ("all", *DATES)
            or tuple(s.acquisition_date for s in scenes) != DATES
            or not all(s.is_synthetic_fixture for s in scenes)):
        raise ValueError("Expected the built-in synthetic acquisitions")
    selected = [s for s in scenes if date == "all" or s.acquisition_date == date]
    pixels, _ = preprocess_scenes(selected)
    if any(not any(p.acquisition_date == s.acquisition_date and p.zone == "rural_buffer"
                   for p in pixels) for s in selected):
        raise ValueError("Clear rural baseline missing")
    summaries, _ = rank_persistent_hotspots(pixels)
    cells = []
    seen = set()
    for c in sorted(summaries, key=lambda item: item.cell_id):
        if (not c.cell_id or len(c.cell_id) > 64 or c.cell_id in seen
                or not bbox.south <= c.lat <= bbox.north or not bbox.west <= c.lon <= bbox.east
                or not math.isfinite(c.mean_lst_c) or not -53.15 <= c.mean_lst_c <= 76.85
                or not -130 <= c.mean_uhi_delta_c <= 130
                or not 1 <= c.valid_scenes <= len(selected)
                or not isinstance(c.is_persistent_hotspot, bool)):
            raise ValueError("Invalid synthetic cell")
        seen.add(c.cell_id)
        cells.append(dict(id=c.cell_id, lat=c.lat, lon=c.lon, zone=c.zone,
                          mean_lst_c=c.mean_lst_c, mean_uhi_delta_c=c.mean_uhi_delta_c,
                          valid_scenes=c.valid_scenes, hotspot=c.is_persistent_hotspot))
    if len(cells) > 2500:
        raise ValueError("Too many cells")
    return {"version": 1, "data_mode": "synthetic_fixture", "study": study, "date": date,
            "units": {"lst": "°C", "anomaly": "°C difference"}, "cells": cells}


def export(output: Path, date: str = "all", bundle: bool = False) -> None:
    value = {d: packet(d) for d in ("all", *DATES)} if bundle else packet(date)
    raw = (json.dumps(value, ensure_ascii=False, sort_keys=True, allow_nan=False,
                      separators=(",", ":")) + "\n").encode("utf8")
    if len(raw) > LIMIT:
        raise ValueError("Oversize export")
    with output.open("xb") as stream:
        stream.write(raw)


def main() -> None:
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--output", required=True, type=Path)
    mode = cli.add_mutually_exclusive_group()
    mode.add_argument("--date", choices=("all", *DATES), default="all")
    mode.add_argument("--bundle", action="store_true")
    args = cli.parse_args()
    export(args.output, args.date, args.bundle)


if __name__ == "__main__":
    main()
