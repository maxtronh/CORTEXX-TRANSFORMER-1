# 05 — Urban Heat Intelligence AI

- **Owner:** Yugwardhan
- **Wave:** 2 / 3
- **Primary sources:** USGS/NASA Landsat 8/9 Collection 2 Level-2 (`ST_B10`, `SR_B4`, `SR_B5`, `SR_B6`, `QA_PIXEL`), NASA MODIS (`MOD11A1` / `MYD11A1` V061), and NASA POWER Daily Meteorology (`T2M`, `T2M_MAX`, `RH2M`)
- **Status:** Prototype implemented with offline synthetic Nagpur pilot fixture, live NASA POWER client, FastAPI service, interactive dashboard, and unit/API tests (`../../submissions/yugwardhan-urban-heat/DATA_AUDIT.md`; no live Landsat/MODIS granule ingestion claimed yet)

## What this prototype does

- **QA-Screened Thermal & Spectral Preprocessing:** Applies Landsat `QA_PIXEL` bitmask filtering (excluding clouds, cirrus, cloud shadows, and water bodies), converts scaled thermal/reflectance values to physical units (`°C` and unitless reflectance), and computes `NDVI` and `NDBI`.
- **Urban-Rural Thermal Anomaly ($\Delta T_{\text{UHI}}$):** Segments pixels into `urban_core`, `suburban`, and `rural_buffer` zones and computes each cell's surface urban heat island intensity relative to the clear-sky rural vegetated baseline.
- **Multi-Summer Hotspot Persistence Ranking:** Tracks recurring high-anomaly cells across multiple summer composites, ranks persistent heat hotspots, and groups adjacent persistent cells into spatial hotspot clusters.
- **1 km-to-30 m Thermal Downscaling:** Trains and evaluates a spatial-block-validated Ridge regression downscaler fusing coarse 1 km MODIS LST with 30 m `NDVI` and `NDBI` predictors.
- **Cooling Intervention Counterfactual Estimator:** Estimates potential surface cooling ($\Delta \text{LST}$) under urban greening ($+\Delta \text{NDVI}$) and cool-roof ($-\Delta \text{NDBI}$) interventions, clearly labeled as model estimates with uncertainty intervals.
- **Mandatory Skin LST vs. 2 m Air Temperature Validation:** Compares satellite skin LST against matched 2 m weather-station air temperature (`T_air_2m`) and NASA POWER regional context, reporting bias, MAE, RMSE, and overpass-time caveats.
- **Local FastAPI Service & Interactive Dashboard:** Serves a local web UI (`http://127.0.0.1:8005`) with interactive thermal/UHI maps, hotspot tables, validation diagnostics, counterfactual sliders, and CSV/GeoJSON exports.

## What this prototype does not do

- Does **not** treat satellite skin land surface temperature (LST) as equivalent to 2 m ambient air temperature or human heat-stress index.
- Does **not** claim clinical heat-health forecasts or operational emergency alerts.
- Does **not** present synthetic test fixtures as live NASA satellite observations.

## Local setup & verification

```powershell
cd projects/05-urban-heat
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -e ".[dev]"
pytest
uvicorn urban_heat_intelligence.api:app --reload --port 8005
```

## Offline Nagpur heat map

Keep the existing Python API, NASA POWER client and dashboard. The exporter
uses the same preprocessing and ranking functions on the built-in synthetic
pilot. It excludes screened-out observations, requires a clear rural baseline
per acquisition, and writes deterministic UTF-8 JSON with exclusive creation.
No provider or database is needed. The original undated v1 packet denotes all
three dates. Use a fresh output path on each run.

Run in projects/05-urban-heat with Python 3.12, the project dependencies,
pytest, Node 24, Playwright 1.55 and Edge already available:

```powershell
$env:PYTHONPATH='src'
python -m pytest
python -m urban_heat_intelligence.offline_map_export --output heat-demo.json
python -m urban_heat_intelligence.offline_map_export --bundle --output heat-bundle.json
$env:HEAT_BUNDLE=(Resolve-Path heat-bundle.json).Path
node --test tests/heat.test.mjs
python tests/browser.py heat-bundle.json .
node dev.mjs heat-bundle.json
```

The loopback preview at http://127.0.0.1:8055/ uses the map adapter with a
simulated SDK and the actual portable summary handler. The existing Python
app's /static/heat-map.html remains file-only. Choose heat-demo.json there.
Files stay in that browser. The standalone viewer never silently replaces a
failed hosted response. Use --date YYYY-MM-DD for one of the three fixture dates.

### Data contract

Only synthetic_fixture v1, up to 750,000 bytes and 2,500 unique cells. The
shared heat-contract.mjs enforces dates, cell identity, units, Nagpur bounds,
zone, finite QA ranges and boolean hotspot flags. A cell with no valid scenes
has null measurements and a false flag. Measured zero contributes normally.
The map omits missing columns while the table retains missing rows. No valid
readings means null means. A cell counts once regardless of scene count.
No cell footprints are supplied, so valid cell counts cannot establish
area coverage. The signed surface anomaly uses the screened rural mean for
each fixture date. Flags are calculated over the selected period. A one-date
flag provides no evidence of persistence. Perspective columns rescale within
each view and do not represent terrain, absolute height or an exposure metric.

### Shared application handoff

Serve the hosted panel on a dedicated module path such as /heat-map.html.
Reserve /static/heat-map.html for the original local file reader. Never
publish dev.mjs or inject the preview attribute into the hosted document.
Before mounting, subscribe to cortex:p05-ready on window and replay the
application's current non-secret expiry metadata. Dispatch cortex:session
with detail {expiresAtMs} on sign-in, account change and renewal, and null
detail on logout or unmount. These events control local cleanup only.

Mount proxy.mjs heatRoute(request, getUserClient, bundle) at the same-origin
GET /api/p05-urban-heat/map?mode=synthetic&date=all. Supply a user-scoped
client for the existing application session and an approved synthetic bundle
on the server. The client invokes POST p05-urban-heat/summarize. Both tiers
require a non-anonymous user. Keep gateway JWT verification enabled. Verify
the deployment bundler includes the shared static/heat-contract.mjs import
before rollout. The offline suite does not exercise a real gateway or login.

### Scientific gates

Land-surface temperature differs from near-surface air temperature. Pin
Landsat and MODIS versions, scaling, cloud and surface QA flags, emissivity,
overpass matching and co-registration. Check rural reference selection and
valid coverage. NASA POWER supplies coarse weather context only. Require
independent spatial and temporal holdouts before any downscaling, forecast
or machine-learning claim. No heat-health risk prediction is established.
