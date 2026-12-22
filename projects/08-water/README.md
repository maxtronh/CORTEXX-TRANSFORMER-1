# Water Resource Intelligence

- **Owner:** Sumit
- **Wave:** 3
- **Initial candidate sources:** Landsat, MODIS, SMAP and GPM
- **Status:** Conditional scope brief documented; water body/pilot period, product sample, gauge reference, and prototype pending.

## Problem statement
Monitor surface-area changes and selected hydrological indicators for a chosen reservoir or water body using satellite observations and supporting hydrometeorological data.

## Intended output
Mapped water extent observations and time-series indicators with source, acquisition time, quality flags, and uncertainty. Surface area is not water volume, availability, or a hydrological forecast without additional validated data.

## First task
Choose a water body and study period; pin Landsat/MODIS/SMAP/GPM product choices and document coverage, units, QA, access, and terms in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Identify gauge/reservoir-level or authoritative water-extent references appropriate to the selected site; do not infer volume from area alone.

## Offline 3D surface-extent draft

From the repository root, serve the checkout locally (e.g. `python -m http.server 8000`) and open `/projects/08-water/demo/`. Only the map is 3D; date controls and area diagnostics are ordinary 2D HTML. The fictional rectangular grid has equal-area 100 m × 100 m cells and no real-world georeference. Three synthetic observation dates include separate water, non-water, and unknown classes. Purple cells are excluded from change when either date is unknown.

The net change is gains minus losses over cells valid on both dates, not the difference of two totals with different usable footprints. Per-date bounds show how much unresolved coverage could change the estimate; they do not measure classification error. There is no bathymetry or inference about water volume or availability.

The undeployed, read-only `supabase/functions/p08-water` source exposes GET with no query for the date catalog, and GET with `?earlier=2025-06-10&later=2025-08-10` for a paired grid and area diagnostics. The demo reads the local shared module; it does not invoke a hosted endpoint. No credentials, database, live provider, downloaded imagery, model training or forecast. Before using real data, verify water-body geometry, product QA, common equal-area grid, date matching and validation against independent reference data. No tests or browser runs performed for this draft.

