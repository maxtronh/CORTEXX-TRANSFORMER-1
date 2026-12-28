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

From the repository root run `node projects/17-solar/demo/dev.mjs` with Node 22+ and open `http://127.0.0.1:8017/projects/17-solar/demo/`. The 3D map displays four fictional sites and columns for matched-day resource means. Controls and data tables are ordinary 2D HTML. Inputs are daily global horizontal irradiation in kWh/m²/day for the same synthetic local day standard (UTC+05:30), not instantaneous power, PV generation or site yield.

The available-day mean preserves per-site coverage but is not the cross-site comparison. Comparable means use dates valid for every site, with a 60% common coverage gate. Missing values are not zero, and the incomplete window withholds the comparison.

Read-only undeployed `supabase/functions/p17-solar` exposes GET catalog or `?window=dry`. The loopback preview injects a local marker and simulates a verified user through an HTTP adapter and the portable handler. Never deploy dev.mjs. The index.html route exercises the hosted UI with simulated transport.

Run node --test projects/17-solar/demo/solar.test.mjs and python projects/17-solar/demo/browser.py from the repository root with Playwright 1.55 and Edge. Screenshots go to the parent directory.

Serve unmarked HTML, display.mjs and view.mjs alongside contract.mjs and solar.mjs. Mount handler(resolve,true) at /api/p17-solar. Resolve a verified nonanonymous user and invokeRaw(path,signal) per request using that user's existing session on the fixed project, raw GET response, no redirects or cache. Keep gateway JWT checks. Listen for cortex:p17-ready and dispatch cortex:session on window with detail {expiresAtMs, identityVersion} on verified login and renewal. A nonnegative safe integer version counter is required, stable on renewal and changed on account switch. Send null on logout. Events only control display lifetime. Both reads cap JSON at 8 KiB and compare with freshly computed synthetic results.

Real POWER use requires product version, units, parameter and UTC or local solar time checks, coarse grid QA and independent irradiance validation. The fictional fixed offset is only for this demo.
