# Ocean Intelligence

- **Owner:** Manthan
- **Wave:** 5
- **Initial candidate sources:** PO.DAAC ocean and wind products
- **Status:** Conditional scope brief documented; ocean variable/region, product sample, reference, and prototype pending.

## Problem statement
Analyze a clearly defined ocean parameter time series for a selected region using NASA PO.DAAC or compatible ocean data products.

## Intended output
Provenance-preserving time series and descriptive statistics for the chosen variable, with units, temporal coverage, QA, and uncertainty. A historical series is not an ocean forecast.

## First task
Choose an ocean question, parameter, region, and time period; pin PO.DAAC products and verify collection/version, units, cadence, access, and terms in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Identify independent in-situ or authoritative reference observations matched to the selected parameter, region, and time period before any accuracy claim.

## Offline sea level anomaly draft

Serve the repository root locally (e.g. `python -m http.server 8000`) and open `/projects/16-ocean/demo/`. A curved rotatable 3D map displays signed fictional sea level anomaly in centimetres. UI and time-series table are ordinary 2D HTML. The map coordinates orient the synthetic grid but do not indicate verified observations.

The four monthly fixtures share a fictional mean sea surface and a calendar for comparison. Regional averages weight each shared valid cell by spherical area using latitude bounds and a fixed longitude width. They use the same footprint for every date and are withheld below 50% common valid area. Missing cells remain excluded, not zero. No trend significance, shoreline height, flood risk or forecast.

The read-only, undeployed Supabase Edge source at `supabase/functions/p16-ocean` returns a GET catalog or `?region=south&date=2025-03-15`. The static demo imports local source, not a hosted API. No live provider, keys, database access, test runs, browser runs or deployment. Real integration would require actual product/reference frames, masks, uncertainty and independent verification.

