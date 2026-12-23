# Urban Growth Intelligence

- **Owner:** Sumit
- **Wave:** 5
- **Initial candidate sources:** Landsat, VIIRS nighttime lights and urban data
- **Status:** Conditional scope brief documented; city/time period, product sample, urban reference, and prototype pending.

## Problem statement
Measure built-up area and land-cover change for a selected urban region and time period using Landsat, VIIRS nighttime lights, and appropriate urban reference data.

## Intended output
Versioned urban extent/change maps and descriptive indicators with definitions, dates, source metadata, and uncertainty. Nighttime lights are an activity indicator, not a direct built-up boundary.

## First task
Choose a city, boundary, and comparison periods; pin Landsat/VIIRS products and verify resolution, compositing, QA, access, and terms in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Identify independent building footprints, land-cover maps, census/urban boundaries, or local references appropriate to the target; align dates and definitions before reporting change accuracy.

## Offline urban land-change draft

Serve the repo root locally (for example, `python -m http.server 8000`) and open `/projects/20-urban-growth/demo/`. The 3D schematic uses a fictional 100 m equal-area grid and ordinary 2D controls. Blocks encode map classes, not actual building footprints, heights, or population.

Signed net built-up area is gain minus loss on cells classifiable in both years. The calculation reports the comparable footprint, excluded area and prior classes for new development; it never treats unknown as non-built. The synthetic nighttime activity index has an independent mask and is not used for a boundary, label, or area estimate.

Read-only, undeployed `supabase/functions/p20-urban-growth` serves GET catalog or `?region=north`; the browser uses its local fixture module. No real imagery, credentials, database, live API, machine learning, tests or deployment. Actual integration would verify matched seasons and grid geometry, independent definitions and validation, and the distinct sampling properties of daytime and nighttime sensors.

