# NASA 20X — Day 1 Starter Workspace

**Mission:** Build 20 independently testable scientific AI modules on a shared data and geospatial platform.

**Team:** Manthan (programme/AI architecture), Yugwardhan (GeoAI/computer vision), Sumit (data engineering/backend), Manoj (scientific research/QA).

**Status:** Day 1 — project foundation and data-feasibility audit. This repository is a starter workspace, not evidence that any model is trained or validated.

## What we do first

Do not begin model training today. First verify that a suitable dataset exists, can be accessed, has enough temporal/spatial coverage, and can support a clearly defined output. A NASA satellite measurement is not automatically ground truth for a real-world outcome.

## Day 1 assignments

| Owner | Wave 1 project | Main source to investigate | Day 1 output |
|---|---|---|---|
| Manthan | NEO Analytics | JPL Small-Body Database (SBDB) and Close Approach Data API | Fetch a small, reproducible sample and document returned orbital/close-approach fields and their uncertainties. |
| Yugwardhan | Wildfire Intelligence | NASA FIRMS active-fire observations (MODIS/VIIRS) | Export a small sample for a chosen date/area; document sensor, confidence, acquisition time, geolocation and limitations. |
| Sumit | Agricultural Intelligence | NASA POWER + SMAP + MODIS vegetation products; Landsat as a finer-resolution option | Compare coverage, spatial/temporal resolution, access requirements and candidate variables for one chosen pilot area. |
| Manoj | Air Quality Intelligence | Aura/OMI atmospheric observations and MODIS aerosol products; identify ground-monitoring validation data | Document which variables are column/aerosol proxies and identify an independent ground-measurement source. |

## Day 1 completion criteria

Each member submits one completed `submissions/DATA_AUDIT_TEMPLATE.md` and updates their row(s) in `data_registry/DATASET_REGISTER.csv`. No model accuracy claim is allowed at this stage.

## Suggested local setup

Python 3.11 or 3.12 is suitable for the common tooling. Start with a small environment; do not download entire satellite archives to a laptop.

```bash
python -m venv .venv
# Windows PowerShell
.venv\\Scripts\\Activate.ps1
python -m pip install --upgrade pip
python -m pip install pandas requests jupyter matplotlib
```

Add geospatial dependencies only when required by the selected dataset: `rasterio`, `geopandas`, `xarray`, `rioxarray`, `shapely`, `pyproj`. These can have platform-specific installation requirements; document your environment before sharing notebooks.

## Git workflow

1. One person creates a GitHub repository named `NASA-20X` (or another agreed name).
2. Keep `main` protected where available; work on branches such as `research/manthan-neo`, `research/yug-wildfire`, `research/sumit-agriculture`, `research/manoj-air-quality`.
3. Submit changes through pull requests. Do not commit API keys, Earthdata passwords, private tokens, large raw satellite files, or personal data.
4. Commit metadata, small samples only when license/terms allow, scripts, notebooks, documentation and reproducibility instructions.

## Ground rules

- Cite the dataset name, provider, product/collection/version, access date, spatial resolution, temporal resolution and license/terms.
- Preserve original units and timestamps; record every transformation.
- Separate observation, derived indicator, model estimate and forecast in labels and documentation.
- Record uncertainty, missingness, geographic coverage and known limitations.
- Never present experimental outputs as an official NASA product or NASA-endorsed result.

## Directory guide

- `docs/` — roadmap, roles, meeting notes and decision log.
- [`PROJECT_DIAGRAMS_INDEX.md`](./PROJECT_DIAGRAMS_INDEX.md) — shared and project-specific architecture and workflow diagrams.
- `data_registry/` — central dataset inventory.
- `projects/` — project briefs and technical specifications.
- `shared/` — common ingestion, geospatial, preprocessing and evaluation code.
- `security/` — defensive execution-gate, runtime-adapter, secret-broker, audit and provenance prototypes; see `security/README.md` for limitations.
- `submissions/` — individual research and data-audit submissions.
