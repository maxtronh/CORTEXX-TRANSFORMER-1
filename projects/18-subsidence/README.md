# Land Subsidence Intelligence

- **Owner:** Yugwardhan
- **Wave:** 5
- **Initial candidate sources:** NISAR and compatible SAR/InSAR products
- **Status:** Conditional scope brief documented; subsidence region, data product availability, ground reference, and prototype pending.

## Problem statement
Measure ground-deformation time series for a selected region using compatible NISAR or other SAR/InSAR products and a documented processing method.

## Intended output
Georeferenced deformation estimates with reference frame, acquisition dates, processing provenance, uncertainty, and coverage. Subsidence interpretation is not a forecast and requires geodetic validation.

## First task
Select a region and phenomenon; verify NISAR mission/product availability or compatible SAR inputs, processing requirements, units, access, and time series in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Identify GNSS, leveling, or other independent geodetic reference measurements and compatible acquisition periods; report reference-frame and atmospheric/processing uncertainty.

## Offline line-of-sight reporting draft

Serve the checkout root locally (e.g. `python -m http.server 8000`) and open `/projects/18-subsidence/demo/`. The 3D schematic displays fictional radar sample points, and the 2D table preserves the synthetic originals and per-date quality. Vertical symbols encode signed LOS values only; positive is toward the sensor.

Ascending and descending fixtures stay in separate viewing frames and are not decomposed into ground-motion components. Each valid sample is referenced by subtracting the same-date value at fixture control R0. Coherence below 0.65 masks that record, or the entire snapshot if the reference fails; this is an arbitrary demo gate, not a validated product QA threshold. No interferogram processing, rate forecast, claim of vertical subsidence or safety advice.

The source-only `supabase/functions/p18-subsidence` serves GET catalog or `?track=ascending&date=2025-02-25`. The demo imports local code, not a deployed API. No external source, secrets, persistence, tests, browser runs or deployment. Future work requires actual orbit/sign conventions, stable reference analysis, atmospheric checks and independent geodetic validation.

