# NASA 20X — Day 1 Starter Workspace

**Mission:** Build 20 independently testable scientific AI modules on a shared data and geospatial platform.

**Team:** Manthan (programme/AI architecture), Yugwardhan (GeoAI/computer vision), Sumit (data engineering/backend), Manoj (scientific research/QA).

**Status:** Integrated 20-module local/staging release candidate (owner-only auth gateway, P0 durable PostgreSQL security schema/adapter, offline archive/DEM bundles, and reproducible verification suites). This repository does **not** certify hosted cloud readiness, live NASA/NOAA data freshness, or trained scientific hazard/yield model accuracy without owner environment setup and live validation.

## Integrated Architecture & Verified Entrypoints

- **Protected Host ASGI Entrypoint:** [`main.py`](./main.py) re-exports [`shared/protected/app.py`](./shared/protected/app.py) (`vercel.json`, `requirements.txt`). Routes cover `/workspace`, `/mission` ([`shared/mission-review/`](./shared/mission-review/)), `/admin` ([`shared/protected/admin.html`](./shared/protected/admin.html)), `/terrain` (Copernicus WorldDEM-90 65x65 Western Ghats DEM), `/platform/preview/<slug>`, and all 20 `/platform/projects/<slug>` modules via [`shared/protected/shell_bridge.py`](./shared/protected/shell_bridge.py).
- **Evidence & Source Separation:**
  - `observed` DB archives (`02, 03, 04, 05, 06, 09, 15, 17`), with `04-coastal` Jan–Jul 2024 preliminary NOAA CO-OPS data explicitly withheld (`quality_hold`) and `03-flood` fallback rainfall isolated from `02-agriculture` temperature.
  - `observed_local_archive` verified extracts (`08-water`, `13-glacier`, `16-ocean`, `20-urban-growth`; promotion SQL prepared in [`shared/protected/metadata-proposal.sql`](./shared/protected/metadata-proposal.sql)).
  - Opt-in FIRMS VIIRS NRT (`01-wildfire`) and untouched synthetic previews with `unknown` live status (`07, 10, 11, 12, 14, 18, 19`).
- **P0 Durable Security State:** [`shared/protected/security-state.sql`](./shared/protected/security-state.sql) (`cortex_security` private schema, narrow `cortex_security_worker` / `cortex_security_retention` roles, atomic `SELECT ... FOR UPDATE` rate limiting, non-evicting revocation storage, zero persistent bearer tokens) paired with [`shared/protected/durable_state.py`](./shared/protected/durable_state.py). Hosted mode (`VERCEL=1`) fails closed (`503`) unless `SUPABASE_PUBLISHABLE_KEY`, `CORTEX_SESSION_SECRET`, `CORTEX_OWNER_EMAIL`, `CORTEX_ALLOWED_HOSTS` / Vercel host, `CORTEX_STATE_URL` (`https://`), and `CORTEX_STATE_TOKEN` are configured and healthy.

## Reproducible Local Verification

```powershell
# 1. Deterministic runtime manifest & stage parity (110 files, 20 modules)
$env:PYTHONPATH='shared/protected;.'; python -B -u shared/protected/bundle_manifest.py --verify

# 2. Isolated PostgreSQL (PGlite) RLS, multi-worker durability, churn, and outage fail-closed tests
node shared/protected/metadata-test.cjs
node shared/protected/commercial-schema-test.cjs
$env:PYTHONPATH='shared/protected;.'; python -B -u shared/protected/durable_state_test.py

# 2b. Native PostgreSQL 17 + PostgREST concurrency/restart gate (not PGlite; disposable localhost Docker containers)
# Pull the digest-pinned images once (or use locally cached images via CORTEX_NATIVE_PG_IMAGE / CORTEX_NATIVE_PGRST_IMAGE).
docker pull postgis/postgis@sha256:188e1d7cc374050c24805fa1e92b97f542dab6ddd402bbfd7eee5e4e6a6afa08
docker pull postgrest/postgrest@sha256:c847127074bd26e1b8d3f7c0e6e01e5346f4b85dd34f5d699fd230af960827c0
$env:CORTEX_NATIVE_PG_IMAGE='postgis/postgis@sha256:188e1d7cc374050c24805fa1e92b97f542dab6ddd402bbfd7eee5e4e6a6afa08'; $env:CORTEX_NATIVE_PGRST_IMAGE='postgrest/postgrest@sha256:c847127074bd26e1b8d3f7c0e6e01e5346f4b85dd34f5d699fd230af960827c0'; python -B -u shared/protected/native_postgres_test.py --no-browser

# 3. Backend unit, source, auth, Shell04, Node (154 checks), pytest, and Edge/Chromium E2E
$env:PYTHONPATH='shared/protected;.'; python -B -m unittest operations_status_test product_routes_test coral_context_test -v
$env:PYTHONPATH='shared/protected;.'; python -B -u shared/protected/sources_test.py
$env:PYTHONPATH='shared/protected;.'; python -B -u shared/protected/auth_test.py
$env:PYTHONPATH='shared/shell04;projects/01-wildfire/src;shared/shell04/serve'; python -B -u shared/shell04/check.py
$env:PYTHONPATH='shared/protected;.'; python -B -u shared/protected/showdown_browser_test.py
```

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
