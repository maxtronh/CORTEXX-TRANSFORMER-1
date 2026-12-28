# Air Quality Intelligence

- **Owner:** Manoj
- **Wave:** 1
- **Initial candidate sources:** Aura/OMI, MODIS aerosol and ground monitoring
- **Status:** Conditional desk data audit completed; no product sample, pilot region, or ground-monitor match verified.

## Problem statement
Assess whether satellite atmospheric indicators can be summarized and compared with independent ground-monitor observations for a defined pollutant, region, and time period. A satellite column measurement or aerosol optical depth is not itself a surface concentration.

## Intended output
Product-specific satellite indicators with acquisition time, units, quality flags, coverage, and missingness; any later surface-concentration estimate requires aligned ground references and independent validation.

## First task
The conditional desk audit is recorded in [DATA_AUDIT.md](../../submissions/manoj-air-quality/DATA_AUDIT.md), and candidate sources are listed in `../../data_registry/DATASET_REGISTER.csv`. Selecting a pollutant and pilot region, retrieving product samples, and matching a ground-monitor reference remain pending.

## Validation
Identify independent reference data before training any predictive model.

## Local synthetic preview

From the repository root with Node 22 or newer run:

    node projects/06-air-quality/dev.mjs

Open http://127.0.0.1:8066/ for the local demo. Only this route injects the preview marker. The development server simulates the user client and invokes the portable handler in process. Even /hosted on this server is a simulation. Never deploy dev.mjs. No remote assets, provider or account required.

    node --test projects/06-air-quality/tests/*.test.mjs
    python projects/06-air-quality/tests/browser.py ..

Browser checks require Python 3.12 with Playwright 1.55 and Microsoft Edge. The output directory receives two screenshots. The script starts a temporary loopback server with fault injection and blocks outside requests.

## Shared application handoff

Serve demo/index.html unchanged with local module paths as mapped in dev.mjs. Register a listener before loading the module. On cortex:p06-ready and every verified nonanonymous login or renewal, dispatch a window CustomEvent named cortex:session with detail {expiresAtMs: <UTC epoch milliseconds>}. Send null detail immediately on logout, invalid session or account change before supplying a new session. No credentials in events. This only controls display lifetime.

Mount proxy.mjs airRoute(request, getUserClient) at /api/p06-air-quality on the same origin. Provide a fresh request-scoped Supabase client from the application's protected session. Keep gateway JWT verification enabled. The adapter and Edge entry both verify the user. Review actual SDK invocation, cookie lifecycle, auth and deployment separately. Never substitute the development client. No production settings changed.

GET ?mode=synthetic returns the catalog. Append &date=2025-11-04 for one day. Observed mode is unavailable. Only the three listed UTC dates, exact schema and fixture scales are supported. Browser responses are limited to 32 KiB. Failed reads clear the display.

## Interpretation

cortexx-synthetic-v1 invents a schematic grid near Nagpur. Coverage counts usable cells out of nine exported cells, without area weighting. AOD at 550 nm is dimensionless. Hourly ground PM2.5 in micrograms per cubic metre is independent. Matching requires the fixture cell identifier and a UTC interval including start and excluding end. Missing readings, screened retrievals, outside stations and time mismatches remain distinct. Heights are graphical only.

Real work requires a pilot choice, product versions and QA, verified time and spatial collocation, monitor representativeness and independent reference validation. Catalog matches alone supply no measurements. No PM conversion, AQI, health advice, forecast or model performance claim.
