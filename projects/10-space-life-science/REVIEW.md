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

This draft adds only a non-biological comparison workflow on a fictional, empty equipment rack; the biological portions of the initial roadmap are not implemented. From the repository root run `node projects/10-space-life-science/telemetry-demo/dev.mjs` with Node 22+ and open `http://127.0.0.1:8010/projects/10-space-life-science/telemetry-demo/`. The controls and diagnostic table are ordinary 2D UI; only the rotatable two-level rack map uses 3D coordinates.

The fixture includes three runs and six channels. Each reading describes instrument enclosure temperature for the first 15 minutes of a run. Raw values, original units, UTC run starts, and calibration flags are preserved. Kelvin is normalized to Celsius only for comparable readings, and a difference is calculated only for matching channels with valid readings in both runs. Missing or unverified values stay unpaired. No actual mission data, experiment protocols, sequences, biomedical data, operating limits, or control interface.

The undeployed `supabase/functions/p10-space-telemetry` source returns a synthetic catalog (GET) or a run comparison (GET with `?first=A&second=B`). The loopback preview injects a local marker and simulates a verified user through an HTTP adapter and the portable handler. Never deploy dev.mjs. The index.html route exercises the hosted UI with simulated transport.

Run node --test projects/10-space-life-science/telemetry-demo/rack.test.mjs and python projects/10-space-life-science/telemetry-demo/browser.py from the repository root with Playwright 1.55 and Edge. The screenshot goes to ../Telemetry25.png.

Serve unmarked HTML and view.mjs alongside contract.mjs and telemetry.mjs. Mount handler(resolve,true) at /api/p10-space-telemetry. Resolve a verified nonanonymous user and invokeRaw(path,signal) per request using that user's existing session on the fixed project, raw GET response, no redirects or cache. Keep gateway JWT checks. Listen for cortex:p10-ready and dispatch cortex:session on window with detail {expiresAtMs} on verified login and renewal, null on logout or before switching accounts. Events only control display lifetime. Both reads cap synthetic JSON at 8 KiB.
