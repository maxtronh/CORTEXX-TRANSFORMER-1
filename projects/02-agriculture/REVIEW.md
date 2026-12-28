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

## Local review only

The standalone dev server is loopback-only and synthetic. It has no user token,
provider connection or remote mode. It serves a 2D coordinate locator when
the shared globe bundle is absent. The fixture contains three August 2024
dates. Other dates return missing measurements. Run from the repository root:

```sh
node --test projects/02-agriculture/tests/*.mjs
node projects/02-agriculture/dev.mjs
```

Open http://127.0.0.1:8022. For browser regression use Edge with Python 3.12,
playwright==1.55.0 and the locally verified shared Cesium 1.148.1 directory
containing Cesium.csp.js, Widgets and Assets. The offline browser uses the
same generated handler output, intercepts HTTP and blocks service workers.
Pass an existing output directory for screenshots.

```sh
python projects/02-agriculture/tests/browser_offline.py <cesium-directory> <output-directory>
```

## Shared shell contract (integration pending)

Mount the 2D panel once, scoped to its own route. Keep the shell navigation
and existing app authentication. Serve app.js and app.css under the module's
static mount (adjust the preview HTML paths when assembling it). Serve the
reviewed CSP-compatible Cesium bundle at /cesium-1.148.1/ with its license,
workers and exact SRI. Match the HTML CSP in the host response. Only the map
needs WebAssembly. Never load third-party scripts in a sign-in page.

Mount proxy.mjs agricultureRoute only on the same origin. Inject a request-
scoped SDK client for a verified application session using the existing
Supabase project. Keep gateway JWT verification on. The edge entry verifies
the caller with that project's Auth service before any provider request.
The static HTML defaults to hosted mode. Only dev.mjs marks the synthetic
preview. Never set data-preview on the shared shell. Install the following
bridge before loading app.js. The host supplies an existing verified session
metadata stream. Subscribe must replay the current state immediately and
deliver sign-in, account change, refresh and logout events. Publish null on
sign-out, uncertainty or unmount. No credential values cross this interface.

```js
const publish = state => window.dispatchEvent(new CustomEvent('cortex:session', {
  detail: state ? {expiresAtMs: state.expiresAtMs} : null
}));
let unsubscribe;
function attachAgriculture() {
  unsubscribe?.();
  unsubscribe = shell.sessionMetadata.subscribe(publish);
}
window.addEventListener('cortex:p02-ready', attachAgriculture);
function detachAgriculture() {
  window.removeEventListener('cortex:p02-ready', attachAgriculture);
  unsubscribe?.();
  publish(null);
}
```

Use absolute UTC epoch milliseconds from the application session. Re-publish
current state after restoring a cached page. Missing or expired metadata blocks
hosted startup even when a browser cookie is present. The timer clears rows,
disposes the map and cancels pending requests. Server checks remain mandatory.
No CORS changes required. Retry map restarts the renderer without changing
weather dates. Browser tests use local assets, with simulated provider failures
and auth events covered separately in lifecycle.test.mjs.

- GET /api/p02-agriculture/presets
- GET /api/p02-agriculture/weather?preset=nagpur&start=2024-08-01&end=2024-08-03

The fixed [POWER daily point](https://power.larc.nasa.gov/docs/services/api/temporal/daily/)
uses AG, T2M (degrees Celsius), PRECTOTCORR (mm/day), UTC and Nagpur
21.1458 N, 79.0882 E. Accept 1–90 inclusive dates from 1981 through yesterday
UTC. Absent readings, fill values and invalid precipitation become null.
Retain measured zero. Date bounds are request limits, not a coverage guarantee.
The optional GIBS backdrop stays on 2024-08-01. Neither its coverage nor
the POWER schema was live-verified here. Validate product selection, actual
provider metadata and independent references before any scientific claims.
