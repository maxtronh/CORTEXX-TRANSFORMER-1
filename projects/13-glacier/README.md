# Snow and Glacier Intelligence

- **Owner:** Manoj
- **Wave:** 3
- **Initial candidate sources:** MODIS, Landsat, ICESat-2 and NSIDC products
- **Status:** Conditional scope brief documented; glacier/period, product sample, reference observations, and prototype pending.

## Problem statement
Measure snow-cover or glacier change for a selected region and period using compatible MODIS, Landsat, ICESat-2, and/or NSIDC products.

## Intended output
Product-specific snow/ice extent, elevation, or change observations with acquisition time, units, QA, and uncertainty. These measurements do not alone establish glacier mass balance or future change.

## First task
Select a glacier/snow region and target variable; pin product collections and verify coverage, temporal cadence, units, QA, access, and terms in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Identify independent field, geodetic, or authoritative reference observations appropriate to the target and dates; report sensor and terrain uncertainty.

## Offline repeat-elevation draft

Serve the repository root locally (for example, `python -m http.server 8000`) and open `/projects/13-glacier/demo/`. The rotating 3D map displays invented repeat-track points in a local frame, with exaggerated terrain-relative relief and no continuous interpolation. Controls and numerical tables are ordinary 2D HTML.

The example subtracts the median observed offset of usable stable rock controls from matched ice-point differences. At least three controls are required. Missing later heights stay unpaired. The illustrative band uses independently assumed per-epoch and offset uncertainties, including a fixed mock offset uncertainty, not a validated error model. No density conversion, mass balance, or forecast.

Read-only undeployed `supabase/functions/p13-glacier` serves GET catalog or `?pair=adequate` for a comparison; the static demo imports its local shared calculation, not a live endpoint. No real location, supplier, credentials, data retrieval, model training or database. Later work needs source-specific vertical datum checks, repeat-track alignment and uncertainty validation against independent evidence. No tests, browser runs or deployment performed.

