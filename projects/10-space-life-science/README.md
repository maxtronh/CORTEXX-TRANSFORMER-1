# Space Life Science AI

- **Owner:** Manthan
- **Wave:** 2
- **Initial candidate sources:** NASA OSDR/GeneLab and PSI
- **Status:** Conditional scope brief documented; biological question, datasets, access, reference, and prototype pending.

## Problem statement
Harmonize selected space-biology study datasets for a narrowly defined cross-study research question while preserving experiment, organism, protocol, and measurement provenance.

## Intended output
A reproducible, provenance-preserving dataset/analysis that describes comparable observations across studies. Cross-study associations are not causal or clinical conclusions.

## First task
Define the biological question, organism, assay, and inclusion criteria; identify exact NASA OSDR/GeneLab or PSI studies and verify metadata, access, and reuse conditions in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No dataset sample has been verified.

## Validation
Use independent studies/replicates where available, account for batch and protocol effects, and have a domain reviewer verify mappings before drawing biological conclusions.

## Offline instrument telemetry companion

This draft adds only a non-biological comparison workflow on a fictional, empty equipment rack; the biological portions of the initial roadmap are not implemented. Serve the repository root locally (for example, `python -m http.server 8000`) and open `/projects/10-space-life-science/telemetry-demo/`. The controls and diagnostic table are ordinary 2D UI; only the rotatable two-level rack map uses 3D coordinates.

The fixture includes three runs and six channels. Each reading describes instrument enclosure temperature for the first 15 minutes of a run. Raw values, original units, UTC run starts, and calibration flags are preserved. Kelvin is normalized to Celsius only for comparable readings, and a difference is calculated only for matching channels with valid readings in both runs. Missing or unverified values stay unpaired. No actual mission data, experiment protocols, sequences, biomedical data, operating limits, or control interface.

The undeployed `supabase/functions/p10-space-telemetry` source returns a synthetic catalog (GET) or a run comparison (GET with `?first=A&second=B`). The browser imports the same source locally, not via a hosted connection. No provider, credentials, persistence or deployment. No tests or browser runs were performed in this pass.

