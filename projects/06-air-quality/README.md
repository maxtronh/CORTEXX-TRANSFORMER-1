# Air Quality Intelligence

- **Owner:** Manoj
- **Wave:** 1
- **Initial candidate sources:** Aura/OMI, MODIS aerosol and ground monitoring
- **Status:** Conditional desk data audit completed; no product sample, pilot region, or ground-monitor match verified.

## Problem statement
Assess whether satellite atmospheric indicators can be summarized and compared with independent ground-monitor observations for a defined pollutant, region, and time period. A satellite column measurement or aerosol optical depth is not itself a surface concentration.

## Intended output
Product-specific satellite indicators with acquisition time, units, quality flags, coverage, and missingness; any later surface-concentration estimate requires aligned ground references and independent validation.

## First task
The conditional desk audit is recorded in [DATA_AUDIT.md](../../submissions/manoj-air-quality/DATA_AUDIT.md), and candidate sources are listed in `../../data_registry/DATASET_REGISTER.csv`. Selecting a pollutant and pilot region, retrieving product samples, and matching a ground-monitor reference remain pending.

## Validation
Identify independent reference data before training any predictive model.

## Offline code draft

From the repository root, use an ordinary local static server (e.g. `python -m http.server 8000`) and open `/projects/06-air-quality/demo/`. The page reads the shared module in the Supabase function directory directly through the local server; do not serve only the demo subfolder. It needs no network providers, CDN, credentials, terrain or basemap. Only the tilted/rotatable layer view is 3D.

The three UTC days use deliberately invented values in a small schematic grid centered near Nagpur. Separate layers and scales keep column AOD (dimensionless) separate from interval-averaged ground PM2.5 (µg/m³). The table reports matched pairs, missing readings, screened cells, unmatched times and monitors beyond the grid. Pairing uses fixture cell identifiers and a half-open interval [start, end); it is not a real geospatial join or concentration conversion. No forecasts, model training, AQI or health guidance.

`supabase/functions/p06-air-quality` contains undeployed, read-only Edge source using the same fixtures: GET without a query gives the catalog; GET with `?date=2025-11-04` returns one day of separate observations and pairing diagnostics. The demo does not call the function. It has no database, provider, auth configuration or CORS changes. Later: agree on a pilot, verify product/monitor coverage and real QA flags, implement spatial and temporal join from source metadata, review endpoint auth, and test the browser and endpoint before deployment. This code-only draft has not been run or tested.

