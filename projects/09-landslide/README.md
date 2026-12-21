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

Serve the repository root locally (e.g. `python -m http.server 8000`) and open `/projects/09-landslide/demo/`. The browser renders a rotatable triangulated hillside, with ordinary 2D scenario controls and cell diagnostics. Heights and 72-hour rainfall are invented on a fictional local 100 m grid. A four-corner difference estimates the slope at each tile center; a missing corner invalidates slope and leaves a mesh hole.

The named scenarios illustrate dry, wet, and incomplete rainfall coverage. A transparent demonstration rule separates cells meeting both example thresholds (24° and 90 mm), one threshold, neither, and unassessed. These values are arbitrary examples, not calibrated triggers. No real location, validated susceptibility rating, event class, model training, alert, or risk probability.

The undeployed read-only `supabase/functions/p09-landslide` source returns a scenario catalog (GET) or one scenario (GET with `?scenario=wet-demo`). The local demo imports its shared module instead of calling a hosted endpoint. No credentials, providers or database access. Future scientific work needs a verified DEM, rainfall alignment, inventory uncertainty and geographically independent validation before any claim. This code-only draft has not been run or tested.

