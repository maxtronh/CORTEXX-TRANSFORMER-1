# Solar Site Intelligence

- **Owner:** Sumit
- **Wave:** 4
- **Initial candidate sources:** NASA POWER solar and meteorological products
- **Status:** Conditional scope brief documented; candidate sites, product sample, local reference, and prototype pending.

## Problem statement
Screen candidate solar sites using NASA POWER solar-resource and meteorological data for a selected region and period.

## Intended output
Comparative solar-resource and weather summaries with query provenance, units, and coverage. Screening indicators are not bankable energy-yield estimates or a site certification.

## First task
Select candidate sites and a decision use case; pin POWER parameters/community/time standard, verify source resolution and API limits, and record a reproducible sample plan in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Compare against suitable local irradiance/weather measurements or independent energy-production records, accounting for site, period, and system configuration.

## Offline solar-resource comparison

Serve the checkout root locally (e.g. `python -m http.server 8000`) and open `/projects/17-solar/demo/`. The 3D map displays four fictional sites and columns for matched-day resource means. Controls and data tables are ordinary 2D HTML. Inputs are daily global horizontal irradiation in kWh/m²/day for the same synthetic local day standard (UTC+05:30), not instantaneous power, PV generation or site yield.

The available-day mean preserves per-site coverage but is not the cross-site comparison. Comparable means use dates valid for every site, with a 60% common coverage gate. Missing values are not zero, and the incomplete window withholds the comparison.

Read-only undeployed `supabase/functions/p17-solar` exposes GET catalog or `?window=dry`. The demo imports the shared module locally. No NASA POWER call, keys, persistence, tests, browser run or deployment. Live integration must pin parameters and time standard, confirm gridded resolution, and evaluate independent site-level references.

