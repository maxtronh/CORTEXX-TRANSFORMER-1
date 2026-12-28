# Methane Intelligence

- **Owner:** Manthan
- **Wave:** 3
- **Initial candidate sources:** EMIT methane products and complementary data
- **Status:** Conditional scope brief documented; plume/use case, product sample, independent confirmation, and prototype pending.

## Problem statement
Locate and characterize methane plume observations in selected EMIT or complementary atmospheric products, preserving scene, retrieval, and quality metadata.

## Intended output
Quality-screened plume observations and product-reported attributes for selected scenes. A detected plume is not by itself a verified source attribution, continuous emission rate, or forecast.

## First task
Select a scientific use case and region; pin EMIT product/version, verify product documentation, retrieval quality, access, units, and terms, and record a reproducible sample plan in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Use independent source/airborne/ground observations where available; account for retrieval uncertainty and scene timing before reporting plume detection or emission estimates.

## Offline methane column prototype

From the repository root run `node projects/11-methane/demo/dev.mjs` with Node 22+ and open `http://127.0.0.1:8011/projects/11-methane/demo/`. Only the rotatable map is 3D. Both scenes are deliberately invented XCH4 in ppb and unrelated to any real satellite product or place.

The demo preserves signed differences from the median of a fixed, separate background sample. It withholds all enhancements if fewer than four background samples are valid, and it never treats QA-masked scene pixels as zero. Edge-connected pixels at or above 22 ppb difference are grouped for illustration when at least three are connected. These arbitrary choices are demo constraints, not a physical retrieval model, plume detector, ground concentration, source attribution, flux estimate or safety guidance.

The undeployed `supabase/functions/p11-methane` source returns either the fixture catalog (GET) or one scene (`?scene=contrast`). The loopback preview injects a local marker and simulates a verified user through an HTTP adapter and the portable handler. Never deploy dev.mjs. The index.html route exercises the hosted UI with simulated transport.

Run node --test projects/11-methane/demo/column.test.mjs and python projects/11-methane/demo/browser.py from the repository root with Playwright 1.55 and Edge. The screenshot goes to ../Methane26.png.

Serve unmarked HTML and view.mjs alongside contract.mjs and column.mjs. Mount handler(resolve,true) at /api/p11-methane. Resolve a verified nonanonymous user and invokeRaw(path,signal) per request using that user's existing session on the fixed project, raw GET response, no redirects or cache. Keep gateway JWT checks. Listen for cortex:p11-ready and dispatch cortex:session on window with detail {expiresAtMs} on verified login and renewal, null on logout or before switching accounts. Events only control display lifetime. Both reads cap JSON at 8 KiB and compare with freshly computed synthetic results.

Future work requires a selected product, verified units, footprint, UTC acquisition times, QA masks, background selection, uncertainties and independent validation.
