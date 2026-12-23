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

Serve the repository root locally (for example, `python -m http.server 8000`) and open `/projects/11-methane/demo/`. Only the rotatable map is 3D. Both scenes are deliberately invented XCH4 in ppb and unrelated to any real satellite product or place.

The demo preserves signed differences from the median of a fixed, separate background sample. It withholds all enhancements if fewer than four background samples are valid, and it never treats QA-masked scene pixels as zero. Edge-connected pixels at or above 22 ppb difference are grouped for illustration when at least three are connected. These arbitrary choices are demo constraints, not a physical retrieval model, plume detector, ground concentration, source attribution, flux estimate or safety guidance.

The undeployed `supabase/functions/p11-methane` source returns either the fixture catalog (GET) or one scene (`?scene=contrast`). The local frontend imports shared logic; no network provider, credentials or database are used. A later phase must pin a specific product and verify its actual units, masks, background procedure, uncertainty and independent reference data. No tests, browser runs, or deployment performed.

