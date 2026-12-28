# Forest Carbon Intelligence

- **Owner:** Manoj
- **Wave:** 5
- **Initial candidate sources:** GEDI, Landsat, MODIS and field references
- **Status:** Conditional scope brief documented; forest region, biomass product, field references, and sample pending.

## Problem statement
Assess forest structure or biomass indicators for a selected region using GEDI, Landsat, MODIS, and suitable field/reference data.

## Intended output
Coverage-aware structure/biomass indicators with product provenance, units, uncertainty, and reference limits. Satellite samples alone do not constitute a complete carbon inventory or verified sequestration estimate.

## First task
Select a forest type, region, and target quantity; pin GEDI/imagery products and verify footprints, collection, units, QA, access, and terms in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Identify independent field plots or other appropriate biomass references, assess footprint/time alignment and sampling bias, and keep held-out plots/regions independent.

## Offline forest footprint draft

From the repository root run `node projects/19-forest-carbon/demo/dev.mjs` with Node 22+ and open `http://127.0.0.1:8019/projects/19-forest-carbon/demo/`. The rotatable local 3D map displays fictional, disjoint footprints. Canopy height and aboveground dry biomass density are separate layers. Controls and summaries are ordinary 2D HTML.

Density means weight only QA-valid sample areas in the chosen group and are withheld below two usable footprints. The uncertainty example uses root-sum-square independent error contributions, not representativeness or a field-validated confidence interval. No interpolation, forest-wide total, carbon conversion, sequestration, credit claim or real location.

Source-only `supabase/functions/p19-forest-carbon` provides a GET catalog or `?stratum=west` summary. The loopback preview injects a local marker and simulates a verified user through an HTTP adapter and the portable handler. Never deploy dev.mjs. The index.html route exercises the hosted UI with simulated transport.

Run node --test projects/19-forest-carbon/demo/forest.test.mjs and python projects/19-forest-carbon/demo/browser.py from the repository root with Playwright 1.55 and Edge. Screenshots go to the parent directory.

Serve unmarked HTML and view.mjs alongside contract.mjs and forest.mjs. Mount handler(resolve,true) at /api/p19-forest-carbon. Resolve a verified nonanonymous user and invokeRaw(path,signal) per request using that user's existing session on the fixed project, raw GET response, no redirects or cache. Keep gateway JWT checks. Listen for cortex:p19-ready and dispatch cortex:session on window with detail {expiresAtMs, identityVersion} on verified login and renewal. A nonnegative safe integer version counter is required, stable on renewal and changed on account switch. Send null on logout. Events only control display lifetime. Both reads cap JSON at 8 KiB and compare with freshly computed synthetic results.

Real GEDI and imagery use requires product-specific footprint QA, geolocation and overlap checks, uncertainty evaluation, a sampling design and independent field validation. Sampled biomass means cannot establish inventory or carbon totals.
