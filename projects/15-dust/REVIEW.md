# Dust Intelligence

- **Owner:** Manthan
- **Wave:** 4
- **Initial candidate sources:** MODIS aerosol and atmospheric products
- **Status:** Conditional scope brief documented; event/region, product sample, surface reference, and prototype pending.

## Problem statement
Describe satellite-observed dust/aerosol events for a selected region and period using MODIS aerosol and complementary atmospheric products.

## Intended output
Quality-screened aerosol/dust indicators and event summaries with product, QA, retrieval times, and coverage. Aerosol optical depth is not a direct surface dust concentration or health exposure measurement.

## First task
Choose a dust-prone pilot region and event definition; pin MODIS/atmospheric products and verify algorithms, units, QA, access, and terms in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Identify independent surface visibility, particulate, meteorological, or event references suitable to the chosen question; do not use satellite AOD alone as surface ground truth.

## Offline aerosol-swath comparison

From the repository root run `node projects/15-dust/demo/dev.mjs` with Node 22+ and open `http://127.0.0.1:8015/projects/15-dust/demo/`. A 3D schematic swath uses three fictional frames, with ordinary 2D controls. AOD is dimensionless, and neither a surface concentration nor a dust speciation measurement.

To compare frame centroids, the demo weights valid pixels by positive AOD above a fixed synthetic background (0.12). Both frames use the same valid footprint. Below 18 shared pixels, or with no positive weights in either frame, displacement is unavailable. This compares spatial patterns; wind is shown independently as velocity-toward components and is not used to propagate dust. No trajectory, forecast, exposure or health claims.

Read-only `supabase/functions/p15-dust` source provides GET catalog or `?earlier=a&later=b` comparisons. The loopback preview injects a local marker and simulates a verified user through an HTTP adapter and the portable handler. Never deploy dev.mjs. The index.html route exercises the hosted UI with simulated transport.

Run node --test projects/15-dust/demo/swath.test.mjs and python projects/15-dust/demo/browser.py from the repository root with Playwright 1.55 and Edge. The screenshot goes to the parent directory.

Serve unmarked HTML and view.mjs alongside contract.mjs and swath.mjs. Mount handler(resolve,true) at /api/p15-dust. Resolve a verified nonanonymous user and invokeRaw(path,signal) per request using that user's existing session on the fixed project, raw GET response, no redirects or cache. Keep gateway JWT checks. Listen for cortex:p15-ready and dispatch cortex:session on window with detail {expiresAtMs, identityVersion} on verified login and renewal. A nonnegative safe integer version counter is required, stable on renewal and changed on account switch. Send null on logout. Events only control display lifetime. Both reads cap JSON at 8 KiB and compare with freshly computed synthetic results.

Real validation would require verified product QA, a common footprint, time matching and independent aerosol observations. The two centroids are descriptive statistics on the same valid cells. They do not track a parcel.
