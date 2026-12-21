# Project 01 Wildfire: end-to-end report

**Release status:** local workflow verified with a deterministic FIRMS test provider; real NASA FIRMS and public production release not signed off.

## Delivered

- The shared 20-project catalog and a 3D satellite replay with date selection, 11 source-verified regional presets, India first, and a 2D fallback.
- NOAA-20 FIRMS integration via a server-side, preset-bounded request. Recent markers and their UTC acquisition times are separate from the dated NASA GIBS background. The table, confidence filter, and optional ten-minute refresh run while the browser page is open.
- A snapshot question box for counts, latest acquisition, high-confidence counts, and strongest reported fire radiative power. It answers from the current response only, rejects unsupported questions, and is not a generative model.
- The server excludes points outside the preset before returning counts, table data, or markers. Regional requests do not modify the legacy dashboard snapshot.

## Verification

- 34 Python tests, 8 JavaScript tests, Ruff and diff checks.
- Headless Chromium against the real local FastAPI application, with mocked FIRMS only: India selection, synthetic API response, row and 3D marker rendering, source-backed FRP answer, unchanged replay date; switching to an empty US fixture clears the previous markers without asserting no fire; the Brazil failure is sanitized and the legacy snapshot stays unchanged.
- Mocked upstream failures, missing credentials, and legacy snapshot isolation are covered by regression tests. Fixture points are synthetic, not observations.

## Reproduce locally

From `projects/01-wildfire` with Python 3.12+ and Node installed:

```sh
python -m pip install -e '.[dev]'
python -m pytest -q
python -m ruff check .
node --test tests/test_wildfire*.cjs
PYTHONPATH=src:tests python -m uvicorn e2e_firms_fixture:app --host 127.0.0.1 --port 8767
```

Open `http://127.0.0.1:8767/platform`. India should return one synthetic observation at 21.5 MW. Use the question box to ask “strongest FRP.” Select the US preset for the empty response and Brazil for the simulated upstream failure. The fixture is local QA only; do not deploy it.

## Remaining release gates

1. Configure the [NASA FIRMS MAP_KEY](https://firms.modaps.eosdis.nasa.gov/api/map_key) in the normal app's server environment, not chat or Git. Verify a real request and the observation and retrieval timestamps; a valid live response can contain zero detections.
2. Public hosting requires authentication and shared rate limits. Continuous server-side monitoring, alerts, generative AI, and fire-spread prediction are not part of this verified local release.
