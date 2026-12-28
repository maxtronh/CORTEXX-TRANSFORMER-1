# Land Subsidence Intelligence

- **Owner:** Yugwardhan
- **Wave:** 5
- **Initial candidate sources:** NISAR and compatible SAR/InSAR products
- **Status:** Conditional scope brief documented; subsidence region, data product availability, ground reference, and prototype pending.

## Problem statement
Measure ground-deformation time series for a selected region using compatible NISAR or other SAR/InSAR products and a documented processing method.

## Intended output
Georeferenced deformation estimates with reference frame, acquisition dates, processing provenance, uncertainty, and coverage. Subsidence interpretation is not a forecast and requires geodetic validation.

## First task
Select a region and phenomenon; verify NISAR mission/product availability or compatible SAR inputs, processing requirements, units, access, and time series in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Identify GNSS, leveling, or other independent geodetic reference measurements and compatible acquisition periods; report reference-frame and atmospheric/processing uncertainty.

## Offline line-of-sight reporting draft

From the repository root run `node projects/18-subsidence/demo/dev.mjs` with Node 22+ and open `http://127.0.0.1:8018/projects/18-subsidence/demo/`. The 3D schematic displays fictional radar sample points, and the 2D table preserves the synthetic originals and per-date quality. Vertical symbols encode signed LOS values only; positive is toward the sensor.

Ascending and descending fixtures stay in separate viewing frames and are not decomposed into ground-motion components. Each valid sample is referenced by subtracting the same-date value at fixture control R0. Coherence below 0.65 masks that record, or the entire snapshot if the reference fails; this is an arbitrary demo gate, not a validated product QA threshold. No interferogram processing, rate forecast, claim of vertical subsidence or safety advice.

The source-only `supabase/functions/p18-subsidence` serves GET catalog or `?track=ascending&date=2025-02-25`. The loopback preview injects a local marker and simulates a verified user through an HTTP adapter and the portable handler. Never deploy dev.mjs. The index.html route exercises the hosted UI with simulated transport.

Run node --test projects/18-subsidence/demo/los.test.mjs and python projects/18-subsidence/demo/browser.py from the repository root with Playwright 1.55 and Edge. Screenshots go to the parent directory.

Serve unmarked HTML and view.mjs alongside contract.mjs and los.mjs. Mount handler(resolve,true) at /api/p18-subsidence. Resolve a verified nonanonymous user and invokeRaw(path,signal) per request using that user's existing session on the fixed project, raw GET response, no redirects or cache. Keep gateway JWT checks. Listen for cortex:p18-ready and dispatch cortex:session on window with detail {expiresAtMs, identityVersion} on verified login and renewal. A nonnegative safe integer version counter is required, stable on renewal and changed on account switch. Send null on logout. Events only control display lifetime. Both reads cap JSON at 8 KiB and compare with freshly computed synthetic results.

Real InSAR use requires product version, orbit, sign and incidence checks, atmospheric and coherence QA, reference stability, uncertainty assessment and independent geodetic validation.
