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

From the repository root run `node projects/13-glacier/demo/dev.mjs` with Node 22+ and open `http://127.0.0.1:8013/projects/13-glacier/demo/`. The rotating 3D map displays invented repeat-track points in a local frame, with exaggerated terrain-relative relief and no continuous interpolation. Controls and numerical tables are ordinary 2D HTML.

The example subtracts the median observed offset of usable stable rock controls from matched ice-point differences. At least three controls are required. Missing later heights stay unpaired. The illustrative band uses independently assumed per-epoch and offset uncertainties, including a fixed mock offset uncertainty, not a validated error model. No density conversion, mass balance, or forecast.

Read-only undeployed `supabase/functions/p13-glacier` serves GET catalog or `?pair=adequate` for a comparison. The loopback preview injects a local marker and simulates a verified user through an HTTP adapter and the portable handler. Never deploy dev.mjs. The index.html route exercises the hosted UI with simulated transport.

Run node --test projects/13-glacier/demo/tracks.test.mjs and python projects/13-glacier/demo/browser.py from the repository root with Playwright 1.55 and Edge. Screenshots go to the parent directory.

Serve unmarked HTML and view.mjs alongside contract.mjs and tracks.mjs. Mount handler(resolve,true) at /api/p13-glacier. Resolve a verified nonanonymous user and invokeRaw(path,signal) per request using that user's existing session on the fixed project, raw GET response, no redirects or cache. Keep gateway JWT checks. Listen for cortex:p13-ready and dispatch cortex:session on window with detail {expiresAtMs} on verified login and renewal, null on logout or before switching accounts. Events only control display lifetime. Both reads cap JSON at 8 KiB and compare with freshly computed synthetic results.

Real repeat-elevation work requires product selection, datum and timing checks, co-registration, slope and stable-reference QA, and independent error validation. These discrete synthetic points support no annualized trend, volume, mass or forecast.
