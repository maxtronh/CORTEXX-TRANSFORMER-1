# Agricultural Intelligence

- **Owner:** Manthan
- **Wave:** 1
- **Initial candidate sources:** NASA POWER, SMAP, MODIS vegetation, Landsat
- **Status:** Conditional desk audit completed; pilot confirmation, product samples, ground reference, and prototype pending.

## Problem statement
Monitor regional vegetation and soil-moisture conditions for the documented Central Valley corn candidate pilot, while separating satellite indicators from field measurements and crop-yield outcomes.

## Intended output
Time-aligned vegetation, soil-moisture, and weather observations with product provenance, QA, units, and coverage; no crop-yield estimate is currently defined.

## First task
See the conditional desk review in [DATA_AUDIT.md](../../submissions/sumit-agriculture/DATA_AUDIT.md). Confirm the documented pilot and obtain product samples and independent reference data before implementing a baseline.

## Validation
Identify independent reference data before training any predictive model.

## Implemented Nagpur prototype

The initial India pilot implements regional weather only. This does not replace the
documented Central Valley corn research candidate. The UI has ordinary 2D controls and
table; only the globe is 3D. A fixed NASA GIBS true-color layer provides geographic
context, not a vegetation index. Soil moisture, independent field validation,
predictions, and integration into the shared project shell are not implemented.

Run from the repository root with Node 24:

```sh
node --test projects/02-agriculture/tests/backend.test.mjs
NODE_USE_ENV_PROXY=1 node projects/02-agriculture/dev.mjs
```

Open `http://127.0.0.1:8022`. The local preview runs the same handler as the
`p02-agriculture` Supabase Edge Function. The function has read-only `/presets`
and `/weather` GET routes, a bounded 90-day UTC time range, and no database writes.
The original NASA data is fetched from the [NASA POWER Daily API](https://power.larc.nasa.gov/docs/services/api/temporal/daily/).

For an authenticated Supabase preview, configure `AG_SUPABASE_FUNCTION_URL` as the
function's HTTPS URL and `AG_SUPABASE_ACCESS_TOKEN` as a valid user access token in
the local server environment only. Never put a session token in Git or browser code.
The local server forwards read-only API requests. The hosted function requires JWT
verification; this does not publish a public UI or expose a database.
