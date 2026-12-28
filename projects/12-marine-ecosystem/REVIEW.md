# Marine Ecosystem Intelligence

- **Owner:** Manoj
- **Wave:** 2
- **Initial candidate sources:** NASA OceanColor and supporting ocean data
- **Status:** Conditional scope brief documented; ecosystem question, region, in-situ reference, and sample pending.

## Problem statement
Describe ocean-colour/chlorophyll indicators and their trends for a selected marine region using NASA OceanColor products and compatible supporting ocean observations.

## Intended output
Quality-screened ocean-colour/chlorophyll observations and temporal summaries with product, units, QA, coverage, and uncertainty. Chlorophyll is an indicator, not a complete measure of ecosystem health.

## First task
Select region, period, and ecological question; pin OceanColor products and verify algorithm, units, QA, resolution, access, and terms in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Identify in-situ water samples or an appropriate independent ecological reference for the selected region and period before interpreting trends as ecosystem change.

## Offline marine indicator draft

From the repository root run `node projects/12-marine-ecosystem/demo/dev.mjs` with Node 22+ and open `http://127.0.0.1:8012/projects/12-marine-ecosystem/demo/`. The 3D map is a fictional equal-area coastal grid; its column heights encode a selected indicator, not depth. Controls and summaries are ordinary 2D HTML.

The two synthetic fixture months show separate chlorophyll-a and SST retrieval masks. Chlorophyll ratios are withheld without three matched calendar-month baseline years and are unrelated to real bloom detection or ecosystem health. Chlorophyll-a and SST means use only the identical valid footprint, and their independent coverages are also reported. No correlations or ecological model are claimed.

The undeployed `supabase/functions/p12-marine` source serves the catalog (GET) or a fixture month (`?month=2025-09`). The loopback preview injects a local marker and simulates a verified user through an HTTP adapter and the portable handler. Never deploy dev.mjs. The index.html route exercises the hosted UI with simulated transport.

Run node --test projects/12-marine-ecosystem/demo/marine.test.mjs and python projects/12-marine-ecosystem/demo/browser.py from the repository root with Playwright 1.55 and Edge. The screenshot goes to ../Marine27.png.

Serve unmarked HTML and view.mjs alongside contract.mjs and marine.mjs. Mount handler(resolve,true) at /api/p12-marine. Resolve a verified nonanonymous user and invokeRaw(path,signal) per request using that user's existing session on the fixed project, raw GET response, no redirects or cache. Keep gateway JWT checks. Listen for cortex:p12-ready and dispatch cortex:session on window with detail {expiresAtMs} on verified login and renewal, null on logout or before switching accounts. Events only control display lifetime. Both reads cap JSON at 8 KiB and compare with freshly computed synthetic results.

Real use requires verified OceanColor and SST products, coast and cloud QA, comparable footprints and times, adequate seasonal baselines and independent validation.
