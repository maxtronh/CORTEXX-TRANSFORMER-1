# Flood Intelligence

- **Owner:** Yugwardhan
- **Wave:** 2
- **Initial candidate sources:** MODIS, Landsat, GPM and elevation data
- **Status:** Conditional scope brief documented; pilot event, product sample, independent flood reference, and prototype pending.

## Problem statement
Map observed flood extent and change over a selected event or region using satellite observations. Flood extent maps are observations at acquisition times, not flood forecasts or proof of flood depth.

## Intended output
Quality-screened observed extent maps and temporal summaries, with acquisition time, source, limitations, and comparison to an independent reference where available.

## First task
Select a pilot flood event/region and exact MODIS/Landsat/GPM/elevation products; document coverage, access, units, and QA in a project-specific data audit and update `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Identify independent flood extent/perimeter references for the chosen event, align acquisition times and spatial resolution, and document uncertainty before any accuracy claim.

## Code-only implementation

This increment adds a local static demo and an undeployed Supabase Edge Function
entry point, `p03-flood`. Their shared fixture consists of three explicitly
synthetic polygon scenes near Nagpur. Dates, event geometry, and extent are not
real observations. The date controls and table are 2D; only the map view uses 3D
perspective, with pitch and bearing. It shows a flat grid without elevation data.

The local preview command for the later verification pass is
`node projects/03-flood/dev.mjs` from repository root. The future backend contract
is `GET /events` and `GET /extent?event=nagpur-demo&acquisition=demo-01`. The
preview reads the shared static fixture and does not call the function.

No live data source, database or credentials were connected in this pass.
No tests were run, nothing was deployed, and the earlier scientific validation
gates remain open. A future source adapter must document the selected product,
quality flags and provenance; a real extent claim requires independently checked
reference data.
