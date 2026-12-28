# Coral Reef Intelligence

- **Owner:** Manoj
- **Wave:** 4
- **Initial candidate sources:** Ocean colour, sea-surface temperature and reef references
- **Status:** Conditional scope brief documented; reef/region, heat-stress products, reference data, and sample pending.

## Problem statement
Analyze marine heat-stress indicators for selected coral reef regions using satellite sea-surface temperature and ocean-colour observations.

## Intended output
Quality-screened heat-stress and ocean-colour observations with dates, product metadata, and uncertainty. Environmental indicators do not establish bleaching or reef condition without biological observations.

## First task
Select reef sites and a study period; pin sea-surface-temperature/OceanColor products and verify their coverage, units, QA, access, and terms in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Identify independent reef surveys or bleaching observations matched to the chosen sites and dates before making ecological or predictive claims.

## Offline environmental heat-exposure draft

From the repository root run `node projects/14-coral-reef/demo/dev.mjs` with Node 22+ and open `http://127.0.0.1:8014/projects/14-coral-reef/demo/`. The 3D cross-section contains four imaginary sites and exaggerated mock depths. Ordinary 2D controls and tables compare daily synthetic SST from two distinct seven-day windows against fixed fixture baselines.

For a complete window, the illustrative exposure is the sum of positive daily SST differences from the site baseline in °C·days. If any day is masked, the total is unavailable rather than interpolated or filled with zero. This demo does not implement NOAA Degree Heating Weeks, bleaching prediction, ecosystem diagnosis, a reef survey or operational guidance.

The read-only, undeployed `supabase/functions/p14-reef` source serves the catalog (GET) and one daily window (`?end=2025-07-14`). The loopback preview injects a local marker and simulates a verified user through an HTTP adapter and the portable handler. Never deploy dev.mjs. The index.html route exercises the hosted UI with simulated transport.

Run node --test projects/14-coral-reef/demo/heat.test.mjs and python projects/14-coral-reef/demo/browser.py from the repository root with Playwright 1.55 and Edge. The screenshot goes to the parent directory.

Serve unmarked HTML and view.mjs alongside contract.mjs and heat.mjs. Mount handler(resolve,true) at /api/p14-reef. Resolve a verified nonanonymous user and invokeRaw(path,signal) per request using that user's existing session on the fixed project, raw GET response, no redirects or cache. Keep gateway JWT checks. Listen for cortex:p14-ready and dispatch cortex:session on window with detail {expiresAtMs, identityVersion} on verified login and renewal. Use a nonsecret version counter stable on renewal and changed on account switch. Send null on logout. Events only control display lifetime. Both reads cap JSON at 8 KiB and compare with freshly computed synthetic results.

The arithmetic uses integer tenths for these one-decimal fixtures. Real use would require verified product QA, temporal and spatial alignment, reference climatology and independent site-date observations.
