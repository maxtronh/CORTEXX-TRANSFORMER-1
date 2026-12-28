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

Serve the checkout root locally (e.g. `python -m http.server 8000`) and open `/projects/19-forest-carbon/demo/`. The rotatable local 3D map displays fictional, disjoint footprints. Canopy height and aboveground dry biomass density are separate layers. Controls and summaries are ordinary 2D HTML.

Density means weight only QA-valid sample areas in the chosen group and are withheld below two usable footprints. The uncertainty example uses root-sum-square independent error contributions, not representativeness or a field-validated confidence interval. No interpolation, forest-wide total, carbon conversion, sequestration, credit claim or real location.

Source-only `supabase/functions/p19-forest-carbon` provides a GET catalog or `?stratum=west` summary; the browser imports local shared calculations. No provider data, keys, database, tests, browser runs or deployment. Real integration would need geolocation/overlap checks, a sampling design, product-specific uncertainties, field evidence and separate carbon-accounting validation.

