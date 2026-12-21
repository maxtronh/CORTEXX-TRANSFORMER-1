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

Serve the repo root locally (for example, `python -m http.server 8000`) and open `/projects/12-marine-ecosystem/demo/`. The 3D map is a fictional equal-area coastal grid; its column heights encode a selected indicator, not depth. Controls and summaries are ordinary 2D HTML.

The two synthetic fixture months show separate chlorophyll-a and SST retrieval masks. Chlorophyll ratios are withheld without three matched calendar-month baseline years and are unrelated to real bloom detection or ecosystem health. Chlorophyll-a and SST means use only the identical valid footprint, and their independent coverages are also reported. No correlations or ecological model are claimed.

The undeployed `supabase/functions/p12-marine` source serves the catalog (GET) or a fixture month (`?month=2025-09`). The demo imports the shared code locally and has no hosted service, provider call, credentials or database. Real use requires verified product semantics, valid coast/cloud masking, comparable spatial and temporal aggregation, longer baselines and independent validation. No tests, browser run or deployment in this phase.

