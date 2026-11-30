# Wildfire Intelligence — Project Overview

## Mission

Provide a reproducible way to explore NASA FIRMS active-fire observations over a
user-selected geographic area and short date range. Outputs are satellite observations
and descriptive indicators—not confirmed fire perimeters or forecasts.

## Users and use

The prototype is intended for environmental researchers and technical reviewers who
need to inspect observation locations, sensor metadata, confidence categories, reported
Fire Radiative Power (FRP), daily counts, and spatial groupings. It is not an operational
emergency-response product.

## Current implementation

| Component | Status |
|---|---|
| FIRMS Area API client | Implemented with bounded product/area/date queries, retry, caching, response-size limit, and CSV normalization |
| Observation contracts | Implemented with coordinate and UTC-time validation |
| Descriptive analysis | Implemented: confidence/source counts, daily counts, FRP summaries, date filtering, and haversine DBSCAN clusters |
| FastAPI service | Implemented with refresh, observation, summary, timeline, cluster, and export routes |
| Web dashboard | Implemented as a static dark map dashboard; markers render only returned API observations |
| SQLite persistence | Implemented for query metadata and normalized observations when `WILDFIRE_DB_PATH` is configured; latest query is restored on restart |
| MCD64A1 burned-area ingestion | Not implemented |
| Live NASA retrieval | Not verified; no `FIRMS_MAP_KEY` is configured in the current environment |
| Independent perimeter validation | Not completed |
| Predictive modeling / spread forecast | Not implemented and outside the current scope |

Focused automated tests use a synthetic CSV fixture and stubbed responses. Passing these
tests verifies code behavior under those fixtures; it does not establish a successful
NASA retrieval, scientific validation, or operational readiness.

## Inputs and outputs

**Inputs:** FIRMS product identifier, bounding box, one-to-five-day interval, and
optional starting date. The backend requires a `FIRMS_MAP_KEY` environment variable.

**Outputs:** normalized point observations, descriptive summaries, UTC daily counts,
nearby-observation clusters, and CSV/GeoJSON exports. The word “cluster” refers only to
spatially grouped observations and does not mean a verified fire incident.

## Scientific boundaries

- Active-fire detections are point observations at satellite acquisition times.
- A detection does not define a fire perimeter or prove that an incident is ongoing.
- Cloud cover, satellite overpass timing, sensor resolution, and product processing
  affect detection coverage and confidence.
- FRP summaries include only values reported by the selected product; summed FRP is
  not a perimeter size or total fire energy estimate.
- No spread estimate, risk forecast, or causal attribution is generated.
- Independent reference perimeters and product-specific validation are still required
  for any future evaluation claims.

## Architecture

```text
Browser dashboard
    │ bounded query / filters
    ▼
FastAPI service ── FIRMS_MAP_KEY (server environment)
    │                       │
    ▼                       ▼
Analysis and exports     NASA FIRMS Area API
    │
    └── optional SQLite store (WILDFIRE_DB_PATH)
```

The service is unauthenticated and is intended for local development only. It must not
be exposed publicly until authentication, rate limiting, production secret management,
and deployment-grade data retention and backup policies are added. The dashboard loads
its Leaflet library and OpenStreetMap tiles from public services; their usage policies
apply.

## References

- NASA FIRMS: <https://firms.modaps.eosdis.nasa.gov/>
- FIRMS Area API documentation: <https://firms.modaps.eosdis.nasa.gov/api/area/>
- NASA MCD64A1 burned-area product: <https://lpdaac.usgs.gov/products/mcd64a1v061/>
- Dataset audit: [submissions/wildfire-intelligence.md](../../submissions/wildfire-intelligence.md)
