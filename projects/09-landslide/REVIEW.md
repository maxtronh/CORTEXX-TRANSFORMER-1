# Landslide Intelligence

- **Owner:** Yugwardhan
- **Wave:** 4
- **Initial candidate sources:** NASADEM, GPM, Landsat and independent event inventory
- **Status:** Conditional scope brief documented; pilot slope/region, event inventory, product sample, and prototype pending.

## Problem statement
Investigate terrain and environmental factors associated with mapped landslide susceptibility in a selected region using NASADEM, precipitation, and imagery inputs plus an independent event inventory.

## Intended output
If data and labels support it, a susceptibility map with calibrated uncertainty and stated validity domain. Susceptibility is not a prediction of event timing or an operational warning.

## First task
Select a region and define the target/event inventory; verify NASADEM/GPM/Landsat versions, dates, access, and alignment, then record evidence in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample or inventory has been verified.

## Validation
Assess event inventory completeness and positional/date uncertainty; use spatially and temporally independent holdout regions/events before any susceptibility accuracy claim.

## Offline terrain screening prototype

From the repository root run `node projects/09-landslide/demo/dev.mjs` with Node 22+ and open `http://127.0.0.1:8099/projects/09-landslide/demo/`. The browser renders a rotatable triangulated hillside, with ordinary 2D scenario controls and cell diagnostics. Heights and 72-hour rainfall are invented on a fictional local 100 m grid. A four-corner difference estimates the slope at each tile center; a missing corner invalidates slope and leaves a mesh hole.

The named scenarios illustrate dry, wet, and incomplete rainfall coverage. A transparent demonstration rule separates cells meeting both example thresholds (24° and 90 mm), one threshold, neither, and unassessed. These values are arbitrary examples, not calibrated triggers. No real location, validated susceptibility rating, event class, model training, alert, or risk probability.

The undeployed read-only `supabase/functions/p09-landslide` source returns a scenario catalog (GET) or one scenario (GET with `?scenario=wet-demo`). The loopback preview injects a local marker and simulates a verified user through an HTTP adapter and the portable handler. Never deploy dev.mjs. The index.html route exercises the hosted UI with simulated transport.

Run node --test projects/09-landslide/demo/terrain.test.mjs and python projects/09-landslide/demo/browser.py from the repository root with Playwright 1.55 and Edge. The screenshot goes to ../Landslide24.png.

Serve unmarked HTML and view.mjs alongside contract.mjs and screen.mjs. Mount handler(resolve,true) at /api/p09-landslide. Resolve a verified nonanonymous user and invokeRaw(path,signal) per request using that user's existing session on the fixed project, raw GET response, no redirects or cache. Keep gateway JWT checks. Listen for cortex:p09-ready and dispatch cortex:session on window with detail {expiresAtMs} on verified login and renewal, null on logout or before switching accounts. Events only control display lifetime. Both reads cap synthetic JSON at 16 KiB.

Any real study requires verified DEM datum, resolution and co-registration, rainfall QA and temporal alignment, inventory uncertainty assessment and geographically independent validation.
