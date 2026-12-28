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

From the repository root run `node projects/16-ocean/demo/dev.mjs` with Node 22+ and open `http://127.0.0.1:8016/projects/16-ocean/demo/`. A curved rotatable 3D map displays signed fictional sea level anomaly in centimetres. UI and time-series table are ordinary 2D HTML. The map coordinates orient the synthetic grid but do not indicate verified observations.

The four monthly fixtures share a fictional mean sea surface and a calendar for comparison. Regional averages weight each shared valid cell by spherical area using latitude bounds and a fixed longitude width. They use the same footprint for every date and are withheld below 50% common valid area. Missing cells remain excluded, not zero. No trend significance, shoreline height, flood risk or forecast.

The read-only, undeployed Supabase Edge source at `supabase/functions/p16-ocean` returns a GET catalog or `?region=south&date=2025-03-15`. The loopback preview injects a local marker and simulates a verified user through an HTTP adapter and the portable handler. Never deploy dev.mjs. The index.html route exercises the hosted UI with simulated transport.

Run node --test projects/16-ocean/demo/level.test.mjs and python projects/16-ocean/demo/browser.py from the repository root with Playwright 1.55 and Edge. The screenshot goes to the parent directory.

Serve unmarked HTML and view.mjs alongside contract.mjs and level.mjs. Mount handler(resolve,true) at /api/p16-ocean. Resolve a verified nonanonymous user and invokeRaw(path,signal) per request using that user's existing session on the fixed project, raw GET response, no redirects or cache. Keep gateway JWT checks. Listen for cortex:p16-ready and dispatch cortex:session on window with detail {expiresAtMs, identityVersion} on verified login and renewal. A nonnegative safe integer version counter is required, stable on renewal and changed on account switch. Send null on logout. Events only control display lifetime. Both reads cap JSON at 8 KiB and compare with freshly computed synthetic results.

Real PO.DAAC product use requires datum and reference checks, geophysical corrections, quality masks, uncertainty assessment and independent validation. This schematic regional grid shows anomalies only.
