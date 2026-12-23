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

Serve the repository root (e.g. `python -m http.server 8000`) and open `/projects/15-dust/demo/`. A 3D schematic swath uses three fictional frames, with ordinary 2D controls. AOD is dimensionless, and neither a surface concentration nor a dust speciation measurement.

To compare frame centroids, the demo weights valid pixels by positive AOD above a fixed synthetic background (0.12). Both frames use the same valid footprint. Below 18 shared pixels, or with no positive weights in either frame, displacement is unavailable. This compares spatial patterns; wind is shown independently as velocity-toward components and is not used to propagate dust. No trajectory, forecast, exposure or health claims.

Read-only `supabase/functions/p15-dust` source provides GET catalog or `?earlier=a&later=b` comparisons; the local demo shares source directly and calls no hosted API. No real provider, credentials, database, tests, browser runs or deployment. Real validation would require product QA, a common geometry, time matching, and independent aerosol context.

