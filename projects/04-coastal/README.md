# Coastal Intelligence

- **Owner:** Sumit
- **Wave:** 2
- **Initial candidate sources:** Landsat and complementary coastline/tide data
- **Status:** Conditional scope brief documented; coast/pilot period, product sample, tide/reference data, and prototype pending.

## Problem statement
Measure shoreline position and change for a selected coastline and time period from appropriately corrected satellite imagery, accounting for tides, seasonality, and sensor differences.

## Intended output
Shoreline observations and change-rate summaries with method, image dates, tide context, uncertainty, and reference comparison. These outputs are not coastal erosion forecasts.

## First task
Select a coastline and analysis period; pin Landsat products and relevant tide/coastline sources, then document spatial/temporal coverage, access, QA, and terms in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Identify independent shoreline surveys/maps and tide observations appropriate to the selected coast; compare matched dates and report positional uncertainty before claiming change accuracy.

## Code-only shoreline comparison

This draft adds a flat-plane perspective map with ordinary 2D controls and a
transect table. Three invented shorelines use a local engineering grid in metres,
not latitude/longitude or a real coast. The same static code supplies the UI and
an undeployed Supabase Edge Function under `supabase/functions/p04-coastal`.

From the repository root, the intended later preview is
`node projects/04-coastal/dev.mjs` at `http://127.0.0.1:8044`. The UI uses only local
module assets. The backend contract is `GET /scenes` and
`GET /comparison?from=demo-a&to=demo-b`. Neither route is connected to a provider.

The code interpolates fixed cross-shore transects, reports signed differences
and combines independent synthetic uncertainties by root-sum-square. It withholds
shifts when the example datum or assumed tide gate disagrees. The 0.15 m cutoff is
only a fixture rule, not a physical correction or production recommendation.
This pass did not run tests, deploy, or connect any APIs. The eventual science
pass still requires product QA, a justified tide correction, georegistration,
and independent shoreline references.
