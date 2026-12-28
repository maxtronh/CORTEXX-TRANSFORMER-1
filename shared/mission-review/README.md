# CORTEX Mission Review (local-only)

This is a **separate read-only product UI prototype**, not the authenticated deployment and not an authorization bypass. It serves only checksum-validated public archive extracts and the existing local verified elevation grid, no database or credentials. The original fixture review on 8044 remains separate.

Prerequisite: existing Python environment used for CORTEX (FastAPI/uvicorn). From this folder, use the official MapLibre package (pinned, no install scripts):
```powershell
npm pack maplibre-gl@6.23.1 --ignore-scripts --registry https://registry.npmjs.org
tar -xf maplibre-gl-6.23.1.tgz package/dist/maplibre-gl.mjs package/dist/maplibre-gl-shared.mjs package/dist/maplibre-gl-worker.mjs package/dist/maplibre-gl.css package/LICENSE.txt
python -B serve.py
```
Open http://127.0.0.1:8048/ on the same computer. It binds loopback only. Do not deploy this preview. Browser requests OpenFreeMap basemap and Mapterhorn public terrain tiles; no personal user data is supplied. OpenStreetMap/OpenMapTiles attribution remains visible. Interactive geographic 3D terrain uses Mapterhorn DEM tiles with 1× exaggeration, source attribution https://mapterhorn.com/attribution/; UI indicates loading/unavailable status. No satellite imagery or location-specific scientific validity claim. In Wildfire/terrain context, the separate verified Copernicus WorldDEM-90 6.016 km sample is an independently verified DEM detail view; it contains no fire detections. Water and urban-growth show coverage bounds, not a classification map. No fake hazard layer. Further GIBS imagery and real provider integration require separately verified layer and date, authorization where required, and proper attribution. NOAA station 9414290 Jan–Jul 2024 advisory: https://tidesandcurrents.noaa.gov/stationhome.html?id=9414290 — coastal January observations excluded from display. Public-map usage https://openfreemap.org/quick_start/; map engine https://github.com/maplibre/maplibre-gl-js. Local data source provenance in validated archive records.

Use `python -B browser_check.py` with existing Playwright/Edge test environment after the local server is running. Test intercepts public map tiles; actual map verified via Brave separately. No production secrets/data or private GitHub changes.
