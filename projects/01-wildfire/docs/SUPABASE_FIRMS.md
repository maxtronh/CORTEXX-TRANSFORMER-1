# Project 01 hosted NASA FIRMS adapter

This additive Supabase backend serves `GET /functions/v1/p01-wildfire?region=IN`. The signed-in Supabase user session belongs in the Authorization bearer header; the NASA MAP_KEY belongs in the Edge Function secret `FIRMS_MAP_KEY`, never in GitHub, frontend code, or a chat. Keep gateway JWT verification enabled. The function additionally checks for a non-anonymous user via Supabase Auth. It does not write to a database.

Regions mirror the current FastAPI map catalog. Their boxes cover verified regional scenes, not necessarily whole countries. The fixed source is NOAA-20 VIIRS near-real-time and NASA's one-day query is not a rolling 24 hours. No arbitrary area or date is accepted. Per-isolate caching and request coalescing limit duplicate calls; these are not global throttling and should be supplemented before public rollout. The response's GeoJSON properties match the existing map renderer.

## Review patch: bind the map to the hosted backend

The signed-in CORTEX shell can pass its configured browser Supabase SDK client
(with the project’s browser-safe publishable configuration) to
`window.CortexWildfire.useSupabase(client)` after the map script loads. A shell
that runs earlier may expose the same client as `window.cortexSupabase`. This
does not create a sign-in UI, load a new SDK bundle or access credential values
directly. The SDK applies the existing session when sending the region-only GET
request. Without a bound client, the standalone FastAPI preview stays local.
Once bound, failures never fall back to the legacy route.

Set `WILDFIRE_ALLOWED_ORIGINS` to a comma-separated list of exact frontend
origins (scheme, host, optional port, no path or trailing slash) before any
future hosted rollout. An unset list denies browser origins, and omitting
`Origin` still requires authentication. The OPTIONS path does not access
NASA, and the function still requires a real, non-anonymous Supabase user for
GET. Keep the gateway JWT setting unchanged. Before release, verify preflight
and an authenticated, same-project India request from the actual host; verify
session expiry, logout, and that the correct region reaches the map and table.

The review patch is intentionally not applied to the remote PR or deployed.
Source contract: [Supabase browser CORS](https://supabase.com/docs/guides/functions/cors) and
[FunctionsClient](https://github.com/supabase/supabase-js/blob/master/packages/core/functions-js/src/FunctionsClient.ts).

## Offline review and host setup

In the shared shell set `window.cortexWildfireHosted = true` before
wildfire-live.js runs, even if binding the SDK later. This blocks the standalone
POST during initialization. Bind the client in the same window. The auth
listener needs an initial session with a future expires_at and a user with
is_anonymous explicitly false. Identity changes clear observations. No SDK
or secret belongs in the offline fixture.

From projects/01-wildfire with Node 24 run
`node --test tests/*.cjs tests/*.mjs`. Open tests/offline-india.html in Edge.
Expect two synthetic rows and two points in the map event. Choose High for
one row and point. This harness disables connections and omits the globe.
The globe tests use mocked Cesium and imagery. Do not open the full platform
for an offline test as it can load external assets.

## Security handoff for private staging

1. In a clean build workspace run `python vendor_cesium.py` from this module
   before packaging. The npm 1.148.1 archive is pinned by SHA-512, with no npm
   lifecycle execution. Serve the entire generated static/cesium-1.148.1/
   directory at /cesium-1.148.1/ including workers, widgets, assets and license.
   Generated files are excluded from Git. Verify the entry script SRI and
   retain all license notices. Digest verification does not audit vendor code.
2. Copy the local paths, integrity and CSP from platform.html and wildfire-globe.js.
   Enforce the CSP as an HTTP response header too. Add frame-ancestors 'none'
   on a top-level login document. Serve only reviewed immutable scripts on this
   origin. Do not permit user uploads as scripts. No CDN scripts, inline script
   grants or JavaScript eval. Inline CSS is for Cesium styles only.
3. Keep login in a dedicated trusted application document with no globe or
   third-party code. Use the existing vetted sign-in flow. Its CSP should only
   allow the required exact auth origin for connections, with no external
   frames or workers. Never transfer credentials to map code or via URLs.
   Site ownership grants no Supabase user privileges.
4. For staging retain same-origin /api/stage-firms and existing verified app
   session checks. Adapt the invoke interface to the proxy after confirming its
   query contract. Reject extra parameters. Never send a service-role request.
   For direct SDK hosting add only the exact approved Supabase HTTPS origin to
   connect-src at build time and configure the exact browser Origin on the edge.
   The default template allows same-origin and GIBS connections only.
5. Before any real credentials verify CSP headers, login separation, worker and
   asset delivery, denied unauthenticated access and logout clearing. Use mock
   data first. Reserve one signed-in India check for separate authorization.

## Owner-only staging transfer checklist (offline review)

The canonical patch targets e8f862a only. Do not apply it to the separate Site.
Rebuild in a clean scratch checkout with Python 3.12. The verified archive is
unchanged. vendor_cesium.py creates Cesium.csp.js by substituting globalThis
for the Knockout global lookup and embedding the existing worker source
directly in its worker blob. Keep the exact script integrity attribute.
The globe CSP permits wasm-unsafe-eval only for WebAssembly. Keep unsafe-eval
and remote scripts disabled. No WebAssembly permission is needed on login.
The supplied Edge test checks a real WebGL2 canvas with software rendering,
synthetic image tiles, fake identity events and no external network.

1. Copy only reviewed globe assets and observation code to the map document.
   Keep the current owner-only Site access control and its same-origin
   /api/stage-firms proxy. No production CORS change is needed for that proxy.
   Do not replace the shared shell with platform.html. Do not copy tests into
   deployed files. No sign-in fields or auth SDK secrets belong in the map.
2. Set cortexWildfireHosted before loading the observation script. Supply a
   trusted adapter with the existing app auth event interface and functions.invoke.
   Map only GET p01-wildfire?region=XX to GET /api/stage-firms?region=XX after
   verifying that contract on the private source. Forward AbortSignal, disable
   caching, reject redirects and preserve status codes. Do not proxy arbitrary
   URLs. Preserve the existing authenticated user transport. Never trust a
   synthetic auth event or Site ownership for authorization. Fail closed if
   the login, proxy, catalog bounds or app identity is unavailable.
3. Check identical canonical presets, dated layers, logout clearing, no CSP
   reports and no unapproved network traffic before requesting owner rollout.
   This review does not authorize live calls, deployment or a login attempt.

From the module with Edge and playwright==1.55.0 in the isolated environment,
run python tests/browser_offline.py. Set WF_EVIDENCE to an existing output
directory for synthetic screenshots. The test intercepts every HTTP request
and blocks service workers. Never point this test at a real host.
