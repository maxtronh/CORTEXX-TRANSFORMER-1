# Urban Growth Intelligence

- **Owner:** Sumit
- **Wave:** 5
- **Initial candidate sources:** Landsat, VIIRS nighttime lights and urban data
- **Status:** Conditional scope brief documented; city/time period, product sample, urban reference, and prototype pending.

## Problem statement
Measure built-up area and land-cover change for a selected urban region and time period using Landsat, VIIRS nighttime lights, and appropriate urban reference data.

## Intended output
Versioned urban extent/change maps and descriptive indicators with definitions, dates, source metadata, and uncertainty. Nighttime lights are an activity indicator, not a direct built-up boundary.

## First task
Choose a city, boundary, and comparison periods; pin Landsat/VIIRS products and verify resolution, compositing, QA, access, and terms in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Identify independent building footprints, land-cover maps, census/urban boundaries, or local references appropriate to the target; align dates and definitions before reporting change accuracy.

## Offline urban land-change draft

From the repository root run `node projects/20-urban-growth/demo/dev.mjs` with Node 22+ and open `http://127.0.0.1:8020/projects/20-urban-growth/demo/`. The 3D schematic uses a fictional 100 m equal-area grid and ordinary 2D controls. Blocks encode map classes, not actual building footprints, heights, or population.

Signed net built-up area is gain minus loss on cells classifiable in both years. The calculation reports the comparable footprint, excluded area and prior classes for new development; it never treats unknown as non-built. The synthetic nighttime activity index uses fictional class and position formulas with additional masking and is not used for a boundary, label, or area estimate.

Read-only, undeployed `supabase/functions/p20-urban-growth` serves GET catalog or `?region=north`. The loopback preview injects a local marker and simulates a verified user through an HTTP adapter and the portable handler. Never deploy dev.mjs. The index.html route exercises the hosted UI with simulated transport.

Run node --test projects/20-urban-growth/demo/growth.test.mjs and python projects/20-urban-growth/demo/browser.py from the repository root with Playwright 1.55 and Edge. The screenshot goes to the parent directory.

Serve unmarked HTML and view.mjs alongside contract.mjs and growth.mjs. Mount handler(resolve,true) at /api/p20-urban-growth. Resolve a verified nonanonymous user and invokeRaw(path,signal) per request using that user's existing session on the fixed project, raw GET response, no redirects or cache. Keep gateway JWT checks. Listen for cortex:p20-ready and dispatch cortex:session on window with detail {expiresAtMs, identityVersion} on verified login and renewal. A nonnegative safe integer version counter is required, stable on renewal and changed on account switch. Send null on logout. Events only control display lifetime. Both reads cap JSON at 8 KiB and compare with freshly computed synthetic results.

Real Landsat and VIIRS work requires product versions, seasonal alignment, QA masks, compatible equal-area grids, agreed definitions and independent held-out classifications. No measured growth, population or forecast is inferred.
