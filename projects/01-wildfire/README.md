# CORTEXX Wildfire Intelligence

- **Owner:** Yugwardhan
- **Current phase:** FIRMS observation API and dashboard prototype
- **Data source:** NASA FIRMS MODIS/VIIRS active-fire detections
- **Status:** Local prototype implemented; no live NASA query has been verified in this workspace.

## What this project does

The prototype retrieves bounded NASA FIRMS Area API queries, normalizes active-fire
records, calculates descriptive summaries and spatial observation clusters, and serves
a dark map dashboard with CSV and GeoJSON export.

**A point is a satellite active-fire observation. It is not a verified incident, fire
perimeter, burned-area boundary, or forecast.** DBSCAN clusters are groupings of nearby
observations only.

## Run locally

From this directory in PowerShell:

```powershell
python -m pip install -e ".[dev]"
$env:FIRMS_MAP_KEY = "<your FIRMS MAP_KEY>"
$env:WILDFIRE_DB_PATH = Join-Path $env:LOCALAPPDATA 'CORTEXX\wildfire\observations.sqlite3'
python -m uvicorn wildfire_intelligence.api:app --app-dir src --host 127.0.0.1 --port 8000
```

`WILDFIRE_DB_PATH` is optional. When set, the backend stores query metadata and
normalized observations in a local SQLite database and restores the latest query after
restart. Without it, the service uses an in-memory SQLite database. Keep the database
outside the repository; it contains observation data but never the FIRMS key.

Open `http://127.0.0.1:8000/`. The dashboard itself loads without a key; a key is required
only to request FIRMS data. Keep the key in the server environment and never put it in
browser code, URLs shared with others, screenshots, or committed files. The Leaflet
library and OpenStreetMap map tiles are loaded from public services and therefore require
an internet connection; follow the tile provider's usage policy.

The dashboard submits a bounded bounding box and a maximum five-day interval. FIRMS
requests use `FIRMS_MAP_KEY` on the backend. This unauthenticated prototype is intended
for local use only and must not be exposed as a public service.

## NASA 20X shared workspace

Open `http://127.0.0.1:8000/platform` with the same local server. The catalog
lists all 20 projects; only Project 01 is integrated. The original observation
dashboard remains available at `/`.

Choose a country and a UTC scene date, then select **Load scene**. **Use sample date**
returns to that country's verified replay. India is selected first. Each menu item
is included because NASA GIBS returned a decodable true-color PNG and a decodable
thermal-anomaly PNG, both with visible pixels, for the advertised sample. Other dates
can be partial, empty, or unavailable. Each extent is a rectangular scene, not
national boundaries, an exhaustive national map, or a coverage guarantee.

| Country | Scene | Verified sample (UTC) |
| --- | --- | --- |
| India | India and neighboring areas | 2024-04-29 |
| Angola | South-central Angola | 2024-08-24 |
| Australia | Grampians, Australia | 2024-12-26 |
| Brazil | Pantanal, Brazil | 2024-09-09 |
| Canada | Quebec, Canada | 2023-06-07 |
| Greece | Evros, Greece | 2023-08-22 |
| Indonesia | Sumatra, Indonesia | 2023-09-28 |
| Portugal | Central and northern Portugal | 2024-09-18 |
| South Africa | Western Cape, South Africa | 2024-01-29 |
| United States | Southern California, United States | 2025-01-08 |
| Zambia | Western and central Zambia | 2024-08-24 |

The replay uses NASA GIBS NOAA-20 VIIRS corrected reflectance and thermal anomalies.
It needs internet access for CesiumJS and NASA imagery, but neither a plugin nor
an API key. It uses an ellipsoid without elevation; if WebGL is unavailable the
same observations can be viewed as 2D imagery or opened in NASA Worldview.
A missing layer, an empty overlay, and visible pixels are presented separately.
Hotspot pixels are not a count of verified fires, a perimeter, a live stream,
or a forecast.

Use **Load latest** in the 3D workspace for recent FIRMS points and their
UTC capture timestamps. The selected regional preset is queried for one day;
the background imagery keeps its independently selected date. Optional refresh
runs every ten minutes while the page is visible. The confidence filter applies
to both the table and markers; the table shows up to 100 rows and the map up to
1,000 points. The original FIRMS observation dashboard remains at `/`.

Configure a free [NASA FIRMS MAP_KEY](https://firms.modaps.eosdis.nasa.gov/api/map_key)
on the server for this feature. No key is required for dated replay. Do not put
the key in browser code, source control, or chat. This local prototype is not
ready for public exposure without authentication and shared rate limits.
[NASA FIRMS](https://firms.modaps.eosdis.nasa.gov/) generally distributes global
near-real-time products within three hours of observation, not three hours from
the start of an event. No predictive model or independent field validation is
provided by the replay.

To validate the browser logic without internet or a GPU, run
`node --test tests/test_wildfire_globe.cjs` from this directory.

## API

- `GET /health` — process and key-configuration status (never returns the key).
- `POST /api/v1/fires/live/{country_code}` — latest available NOAA-20 points for one preset; does not replace the legacy snapshot.
- `GET /api/v1/map-coverage` — packaged country replay extents, verified scene dates, and source layers; no credentials required.
- `POST /api/v1/fires/refresh` — retrieve one FIRMS Area API query.
- `GET /api/v1/fires` — GeoJSON observation points; supports confidence and date filters.
- `GET /api/v1/fires/summary` — counts and descriptive FRP summaries.
- `GET /api/v1/fires/timeline` — observation count by UTC acquisition date.
- `GET /api/v1/fires/clusters` — DBSCAN groupings using haversine distance.
- `GET /api/v1/export/csv` and `/api/v1/export/geojson` — filtered downloads.
- `GET /api/v1/burned-area` — explicit `501` until MCD64A1 ingestion is implemented.

Example refresh body:

```json
{
  "source": "VIIRS_NOAA20_NRT",
  "west": -125,
  "south": 32,
  "east": -119,
  "north": 42,
  "days": 1
}
```

An optional `start_date` selects the beginning of the requested interval. Supported
products and parameters are validated by the backend; the Area API interval is limited
to one through five days.

## Project layout

```text
src/wildfire_intelligence/
  analysis.py        Descriptive summaries, date/confidence filters, DBSCAN clusters
  api.py             FastAPI routes and dashboard serving
  firms.py           FIRMS client, CSV normalization, bounded retries/cache
  models.py          Validated observation and query contracts
  storage.py         SQLite query snapshots and observation persistence
  static/            Dashboard HTML, CSS and JavaScript
tests/
  fixtures/          Clearly labeled synthetic test CSV; not NASA data
```

## Verify

```powershell
python -m pytest -q
python -m ruff check .
```

Tests use synthetic records and stubbed HTTP responses. They do not prove that a live
NASA query succeeded or validate the observations scientifically.

## Current limitations and next phases

1. Configure a valid FIRMS MAP_KEY and record a real, bounded query's source, retrieval
   time, parameters, and parsing metrics without recording the key.
2. Expand SQLite migrations and add deployment-grade retention, access control, and
   backup policies before storing data in a shared environment.
3. Implement MCD64A1 burned-area ingestion and validation against independent reference
   perimeters before reporting perimeter or burned-area results.
4. Add deployment authentication, rate limiting, operational logging, and secret
   management before any shared or public deployment.
5. Improve dashboard interaction and tests using representative, clearly attributed
   real observations.

No predictive fire-spread model is implemented or claimed.

## Team implementation update — 2026-12-01

This section is the email-ready handoff for the current implementation and verification
status. Future implementation work should add a dated update here, including changed
components, validation performed, and any remaining blockers. Never include credentials.

### Implemented

- **FIRMS client:** bounded Area API requests (one to five days), supported-product
  validation, timeout/retries, response-size limit, in-memory response caching, CSV
  parsing, deduplication, and sanitized API errors.
- **Data contracts and normalization:** bounding-box and coordinate validation,
  timezone-aware UTC acquisition times, satellite/instrument metadata, confidence
  normalization, FRP and other optional sensor fields, and preservation of source CSV
  fields.
- **Analysis and API:** confidence/date filtering, daily summaries, FRP summaries,
  haversine DBSCAN groupings, GeoJSON observations, CSV/GeoJSON exports, health status,
  and an explicit not-implemented response for burned-area ingestion.
- **Dashboard:** locally served map interface, filters, observation details, summaries,
  timeline, and exports. It displays API results; synthetic test records are not
  presented as NASA observations.
- **SQLite:** optional local persistence through `WILDFIRE_DB_PATH`, schema version 1,
  query metadata and normalized observations, integrity checks, and startup restoration
  of the latest query. The database does not store the FIRMS key.

### Verification evidence

- **Offline regression:** 26 tests passed using synthetic fixtures and stubbed FIRMS
  responses. These tests verify software behavior, not a live NASA retrieval.
- **Build and lint:** Ruff passed; the wheel build succeeded and included the storage
  module.
- **Local operations:** an isolated loopback smoke test verified backend health,
  SQLite schema initialization/integrity, graceful shutdown and restart, and dashboard
  HTML/JavaScript delivery. It used a temporary empty database that was removed after
  the test; no query was saved in that run.
- **Persistence boundary:** successful refreshes are inserted as query snapshots, and
  startup reloads the newest snapshot. No user-facing query-history endpoint or live
  observation persistence has been verified.

### Live-data status and blockers

- **No live NASA FIRMS request has been completed.** Therefore there is no verified live
  HTTP status, response row count, live schema result, or real observation to show on
  the dashboard.
- At the latest assistant-side environment check, `FIRMS_MAP_KEY` and
  `WILDFIRE_DB_PATH` were both unavailable and no local backend was listening on port
  8000. A user's separate terminal may have a different environment.
- A MAP_KEY was pasted into chat and should be treated as exposed. Revocation and
  replacement have not been confirmed. Do not copy any key into this README, email, code,
  screenshots, or chat.
- The project audit must remain **Conditional** until sufficient real sample evidence
  is obtained. MCD64A1 ingestion and independent perimeter validation remain future work.

### Earlier repository handoff

At the time of the initial verification, no commit or push had been made. The Wildfire
implementation and handoff were later pushed in commit `c061cae`; the pre-existing
Security components were pushed in commit `668bad8`. These are historical handoff notes.

## Related Cline Security-module update — 2026-12-01

This is a separate project from Wildfire Intelligence. The following status was provided
by Cline and is recorded here for team handoff; it is not part of this Wildfire codebase.

**Reported project location:**
`C:\Users\dell\Downloads\CORTEXX-TRANSFORMER-1-main\CORTEXX-TRANSFORMER-1-main`

### Gate Runner — Cline-reported implementation

**Reported file:** `security\gate_runner\gate_runner.py`
**Reported status:** implemented and verified; three demo scenarios reported passing.

Cline reported these features:

- `Decision` enum with ALLOW, DENY, and APPROVAL_REQUIRED outcomes.
- `Permission` enum with eight permission types.
- `GateDecisionRequest` and `GateDecisionResponse` dataclasses.
- `GateRunner.validate_request()` with OPA governance integration.
- Command-safety validation, resource limits (CPU, memory, time), and privileged
  operation detection.
- Deterministic ALLOW/DENY/APPROVAL_REQUIRED decisions.
- Audit-log generation with correlation IDs.

**Reported run command** from that repository root:
`python security\gate_runner\gate_runner.py`

The folder and Gate Runner file were confirmed to exist. The implementation, OPA
integration, and three demo scenarios were not independently reviewed or rerun here.

### Other modules — Cline-reported source status

Cline reported that source code was provided for these modules, but still needed to be
saved to the listed files. Their presence and behavior were not independently verified.

| Module | Reported save location |
|---|---|
| MicroVM Runtime | `runtime\microvm\microvm_runtime.py` |
| Secrets Broker | `security\secrets_broker\secrets_broker.py` |
| eBPF Auditor | `security\ebpf_auditor\ebpf_auditor.py` |
| SLSA Attestation | `supply_chain\slsa_attestation\slsa_provenance.py` |
| Mutation & Chaos | `verification\mutation_chaos.py` |
| SCIP Graph | `code_intelligence\scip-graph\indexer.py` |
| End-to-End Integration | `integration.py` |

Cline also reported that `yugwardhan`'s `DATA_AUDIT.md` is partially filled; that claim
was not independently checked. At the time of this initial report, the Cline feature,
test, and source-availability statements above had not been independently verified.

### Cline Gate Runner follow-up — 2026-12-01

The reported Downloads folder was inspected. It is not a Git repository, and only the
Gate Runner file was present among the eight reported module paths; the other seven
source files were unavailable to import or push. The tracked Security project already
contained implementations for the MicroVM runtime, secrets broker, eBPF event auditor,
SLSA provenance, and an offline integration demo, so duplicate copies were not added.
The downloaded Gate Runner differs from this repository's existing implementation and
was not copied verbatim. Review found that the downloaded file's OPA policy method is a
local stub, so the report's "OPA governance integration" was not confirmed as live.

Instead, `security/cline_gate_runner.py` was added as a local handoff demo that reuses
the repository's existing GateRunner and a static demo policy. It evaluates three
scenarios (allowed process permission, denied privileged permission, and denied
outbound-network permission); it does not execute the example commands or contact OPA.
The previously absent capabilities were implemented in the tracked Security project:
`security/verification/mutation_chaos.py` provides bounded token mutations and named,
one-shot in-memory fault signals; `security/code_intelligence/scip_graph/indexer.py`
builds a bounded Python AST symbol graph without executing source; and
`security/integration.py` exposes the offline end-to-end demo. The graph is CORTEXX JSON,
not a protobuf-compatible SCIP index, and call resolution is heuristic.

The Security test suite passed (41 tests), Ruff passed, the integration demo passed, and
the built wheel includes the new modules. These results verify the tracked implementations
and tests; they do not verify the unavailable Cline source files or a live OPA service.

These Security changes are separate from the Wildfire application. No live FIRMS query
was made. The implementation and handoff updates were published in commit `80954d0` to
`origin/feat/security-components`.

### Wildfire dataset-audit update — 2026-12-07

The [Wildfire dataset audit](../../submissions/yugwardhan-wildfire/DATA_AUDIT.md) and
project 01 row in the [dataset register](../../data_registry/DATASET_REGISTER.csv) were
completed as a documentation-based feasibility review using official FIRMS API
documentation accessed on this date. The verdict remains **Conditional**: no live FIRMS
request or real sample has been verified, the pilot geography and dates are not
selected, and no independent perimeter reference has been acquired. The four-record
test fixture is synthetic and is not NASA data. No MAP_KEY was used or recorded.
