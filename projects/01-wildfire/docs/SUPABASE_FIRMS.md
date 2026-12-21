# Project 01 hosted NASA FIRMS adapter

This additive Supabase backend serves `GET /functions/v1/p01-wildfire?region=IN`. The signed-in Supabase user session belongs in the Authorization bearer header; the NASA MAP_KEY belongs in the Edge Function secret `FIRMS_MAP_KEY`, never in GitHub, frontend code, or a chat. Keep gateway JWT verification enabled. The function additionally checks for a non-anonymous user via Supabase Auth. It does not write to a database.

Regions mirror the current FastAPI map catalog. Their boxes cover verified regional scenes, not necessarily whole countries. The fixed source is NOAA-20 VIIRS near-real-time and NASA's one-day query is not a rolling 24 hours. No arbitrary area or date is accepted. Per-isolate caching and request coalescing limit duplicate calls; these are not global throttling and should be supplemented before public rollout. The response's GeoJSON properties match the existing map renderer.

Existing browser/FastAPI requests are unchanged. This endpoint is an authenticated backend target for a later shared frontend/session connection, not a claim that the old browser route already uses Supabase. Test known valid authenticated India requests, out-of-region filtering, real empty results, stale/error reporting, and session handling before wiring it into a production UI.
