# Coastal Intelligence

- **Owner:** Sumit
- **Wave:** 2
- **Initial candidate sources:** Landsat and complementary coastline/tide data
- **Status:** Conditional scope brief documented; coast/pilot period, product sample, tide/reference data, and prototype pending.

## Problem statement
Measure shoreline position and change for a selected coastline and time period from appropriately corrected satellite imagery, accounting for tides, seasonality, and sensor differences.

## Intended output
Shoreline observations and change-rate summaries with method, image dates, tide context, uncertainty, and reference comparison. These outputs are not coastal erosion forecasts.

## First task
Select a coastline and analysis period; pin Landsat products and relevant tide/coastline sources, then document spatial/temporal coverage, access, QA, and terms in a project data audit and `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Identify independent shoreline surveys/maps and tide observations appropriate to the selected coast; compare matched dates and report positional uncertainty before claiming change accuracy.

## P04 local synthetic comparison

Only three invented dates are supported. The SVG map projects a flat engineering
grid in metres with pitch and bearing. The cross-shore axis is exaggerated 3x.
No WGS84 coordinates, actual coastline, elevation, tide correction, erosion
estimate, validated model or forecast is supplied. Two dates do not establish
a trend. Controls and tables remain ordinary HTML.

Run from the repository root with Node 24. The browser test uses Python 3.12,
Playwright 1.55 and Edge. It starts its own ephemeral loopback server.

```sh
node --test projects/04-coastal/tests/*.test.mjs
python projects/04-coastal/tests/browser.py .
node projects/04-coastal/dev.mjs
```

Open http://127.0.0.1:8044 for the standalone synthetic preview. GET /scenes
and GET /comparison?from=demo-a&to=demo-b also accept the /api/p04-coastal
prefix. The p04.v1 envelope labels source, grid and synthetic mode. Only
mode=synthetic or omission enables the example. Historical mode returns
404 historical_unavailable. No automatic fallback is permitted. Empty
payloads are invalid in this fixed three-scene contract. Missing crossings
are reported per transect. A missing or invalid response clears the display.

Lines must contain 2-128 finite points with strictly increasing alongshore
coordinates from 0 to 500 m and cross-shore coordinates from 0 to 90 m.
Interpolate without extrapolation at 100, 250 and 400 m. Signed shift equals
comparison minus baseline. Positive is seaward by fixture convention.
Only compatible DEMO-0 tide readings within 0.15 m pass the illustrative
gate. It has no scientific standing. The combined positional sigma assumes
independent errors and uses hypot(3,4) = 5 m for A to B.

## Host integration pending

Bundle map.mjs with contract.mjs from supabase/functions/p04-coastal. Use the
unmodified hosted HTML without the local data-preview marker. Mount
proxy.mjs coastalRoute(request, getUserClient) on /api/p04-coastal/*.
Supply a user-scoped SDK client per request from the existing app session.
Keep gateway JWT verification on. The Edge entry checks the application user
independently. Never deploy dev.mjs or tests/adapter.mjs as the adapter.

Listen for cortex:p04-ready before mount and replay current application
session metadata. Dispatch cortex:session on window with detail.expiresAtMs
in UTC epoch milliseconds on sign-in, renewal or account change. Dispatch
null detail on logout and unmount. These events manage browser cleanup only.
The offline test exercises the real proxy and portable handler with simulated
SDK and identity responses. It never verifies a deployed gateway or login.

## Scientific gates

Select a real coastal area and dates, pin Landsat collection and product
versions, screen cloud, shadow and quality flags and define a stable shoreline
proxy. Verify co-registration. Match tide station, acquisition time and vertical
datum. Justify any water-level correction using slope and a documented error
model including covariance. Compare with independent temporally matched
shoreline surveys and report residuals, coverage and uncertainty before
claiming accuracy.
