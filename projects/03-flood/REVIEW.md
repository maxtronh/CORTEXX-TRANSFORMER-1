# Flood Intelligence

- **Owner:** Yugwardhan
- **Wave:** 2
- **Initial candidate sources:** MODIS, Landsat, GPM and elevation data
- **Status:** Conditional scope brief documented; pilot event, product sample, independent flood reference, and prototype pending.

## Problem statement
Map observed flood extent and change over a selected event or region using satellite observations. Flood extent maps are observations at acquisition times, not flood forecasts or proof of flood depth.

## Intended output
Quality-screened observed extent maps and temporal summaries, with acquisition time, source, limitations, and comparison to an independent reference where available.

## First task
Select a pilot flood event/region and exact MODIS/Landsat/GPM/elevation products; document coverage, access, units, and QA in a project-specific data audit and update `../../data_registry/DATASET_REGISTER.csv`. No sample has been verified.

## Validation
Identify independent flood extent/perimeter references for the chosen event, align acquisition times and spatial resolution, and document uncertainty before any accuracy claim.

## P03 offline review

The sole event is fictional Nagpur. Three hand-drawn scenes have illustrative
UTC timestamps only. The interface fetches the catalog and selected collection
from the actual local handler. It never imports polygon fixtures. The SVG uses
a flat longitude/latitude grid with pitch, bearing and perspective division.
It is a geometric projection without terrain, raster cells, measured height,
water depth, operational advice, observed perimeter or forecasts. Controls,
status and both tables are ordinary DOM elements.

From the repository root with Node 24:

```sh
node --test projects/03-flood/tests/*.mjs
node projects/03-flood/dev.mjs
```

Open http://127.0.0.1:8033. The local server binds only loopback. Its HTML
injection enables synthetic preview only. Standalone /events and
/extent?event=nagpur-demo&acquisition=demo-01 remain available. The UI uses
the /api/p03-flood prefix. Run the Edge regression separately with Python 3.12,
Playwright 1.55 and an existing screenshot directory:

```sh
python projects/03-flood/tests/browser.py .
```

The test starts and stops a separate ephemeral loopback server. It uses the
real local routes, then deliberately delays or modifies individual responses
to exercise failure, empty, no-data and multiple-feature rendering.

## Transport and integration

Only GET is supported. /events takes optional mode. /extent requires exactly
one event and acquisition and optional mode. Missing mode means synthetic.
Historical requests return 404 historical_unavailable without a retry against
fixtures. Unknown or duplicate keys and query strings longer than 200 characters
are invalid. Error bodies use an error code and responses are not cached.

The only supported shapes are simple exterior Polygon rings in WGS84
longitude, latitude order inside the declared Nagpur box. Reject holes and
MultiPolygon as a unit. Budgets are 16 features, 128 positions per ring and
512 positions overall including closure, plus a 65536-byte JSON limit.
A valid empty collection and unavailable coverage have distinct metadata.
Neither establishes an absence of flooding.

For shared integration, serve the panel on a dedicated module route under the
existing 2D shell. Bundle view.mjs and its sibling contract.mjs from
supabase/functions/p03-flood. Do not publish dev.mjs or inject the preview
attribute. Mount proxy.mjs floodRoute(request, getUserClient) on the same-origin
/api/p03-flood routes. Supply an existing per-request user-scoped Supabase SDK
client. Never use a shared session. Keep JWT verification enabled. The edge
entry checks the user separately. No production configuration is changed.

Register the shell listener before mounting. On cortex:p03-ready replay current
verified application session metadata. Dispatch cortex:session on window with
detail {expiresAtMs} in epoch milliseconds on sign-in, renewal or account change.
Dispatch null detail on logout or unmount. The browser uses only expiry metadata
for display cleanup. Server authorization is always required. Mocked adapter
tests do not verify the actual hosted gateway, session or deployment.

## Historical acceptance gates

Select a real event, time window and independently timestamped perimeter first.
Compare MODIS temporal sampling with Landsat spatial detail for that event.
Record exact products, collection versions, acquisition UTC, footprint, pixel
size, valid fraction, cloud/shadow and missing-pixel masks. Define a comparable
pre-event permanent-water baseline and explicitly distinguish newly inundated,
background water and unknown pixels. GPM rainfall is context only. A DEM
describes terrain and cannot establish water depth by itself. Match independent
references by acquisition time, resolution, footprint and valid-pixel mask.
Document uncertainty and independent checks before any accuracy statement.
No historical product has been selected or sampled here.
