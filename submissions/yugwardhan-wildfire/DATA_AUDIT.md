# Dataset Audit — Wildfire Intelligence

**Owner:** Yugwardhan<br>
**Date (YYYY-MM-DD):** 2026-12-07<br>
**Pilot geography / target object:** Not selected. The prototype example bounding box is west=-125, south=32, east=-119, north=42; this is illustrative and is not an approved study area.<br>
**Time window:** Not selected. The prototype supports bounded one-to-five-day FIRMS Area API requests; an example request is one day.<br>
**Feasibility verdict:** CONDITIONAL

## 1. Scientific problem

- **Question:** Can satellite active-fire observations be retrieved and summarized reproducibly for a selected area and short time period?
- **Users:** Environmental researchers and technical reviewers. The prototype is not an operational emergency-response product.
- **Output:** Geolocated active-fire observations and descriptive counts, confidence/source summaries, reported fire radiative power (FRP) statistics, daily counts, and proximity-based observation clusters. These outputs do not confirm an incident or perimeter and do not estimate fire spread or future risk.
- **Target:** There is no supervised prediction target in the current scope.

## 2. Dataset inventory

### Primary source — NASA FIRMS active-fire observations

- **Provider and dataset/product:** NASA Fire Information for Resource Management System (FIRMS), MODIS and VIIRS active-fire detections. Example source identifiers include `VIIRS_NOAA20_NRT`; select and record one product identifier for each query.
- **Version / collection / processing level:** The FIRMS API documentation reported API version 4.2.14 when accessed. This is the API version, not a sensor product collection/version. The prototype does not yet retain a verified live product-version record. FIRMS provides near-real-time and standard products; availability depends on the selected source and date.
- **Official documentation:** [FIRMS Area API](https://firms.modaps.eosdis.nasa.gov/api/area/), [data availability API](https://firms.modaps.eosdis.nasa.gov/api/data_availability/), and [FIRMS active-fire service](https://firms.modaps.eosdis.nasa.gov/active_fire/). Accessed 2026-12-07.
- **Access and authentication:** HTTPS Area API CSV request using a free FIRMS MAP_KEY. Keep the key server-side in `FIRMS_MAP_KEY`; never put it in this audit, source control, browser code, screenshots, or shared URLs. The API documentation describes a 1–5 day query range and supports an optional `YYYY-MM-DD` start date. The application further limits requests to a bounded area and one to five days.
- **Spatial coverage and resolution:** MODIS/VIIRS source availability and coverage are product-specific; the Area API accepts bounding boxes within the global longitude/latitude range. Detection footprint/resolution varies by sensor and product. A single resolution is not asserted because a product/version has not yet been pinned and verified for the pilot.
- **Temporal coverage and resolution:** Near-real-time (NRT) and standard-processing (SP) sources are available, with dates discoverable through the data-availability endpoint. Records are satellite overpass observations with acquisition date/time, not continuous monitoring. Historical coverage depends on the selected sensor/product and must be checked for the chosen dates.
- **Variables and units:** Latitude/longitude in decimal degrees; acquisition date/time; satellite/instrument and source identifier; product-specific confidence; FRP in megawatts where supplied; brightness-temperature fields in kelvin where supplied; and other product-specific source fields. Fields and confidence semantics vary by product. The CSV does not provide a separately verified CRS declaration in this audit.
- **Format:** FIRMS Area API CSV. The application normalizes records and can export CSV and GeoJSON.
- **Usage and attribution:** The API requires a free MAP_KEY. Confirm the selected product's current documentation, notices, attribution, and redistribution terms before publication. Cite NASA FIRMS and the exact sensor/product/source used.
- **Date accessed:** 2026-12-07 for the official API and service documentation.

### Validation reference — not yet selected

- **Candidate:** For a United States pilot, consider independently produced incident/perimeter records such as applicable Monitoring Trends in Burn Severity (MTBS) products or authoritative regional incident perimeters. See the [USGS Burn Severity direct-download page](https://burnseverity.cr.usgs.gov/direct-download). This is a candidate source, not a verified ground-truth dataset; geographic coverage, event eligibility, dates, and perimeter quality must be checked after selecting the pilot area.
- **Important distinction:** NASA MCD64A1 burned-area data is a possible future comparison product, not an independent ground-truth perimeter and is not ingested by the current prototype. Its use would require a separate product-level audit and validation plan.

## 3. Sample evidence

- **Example query only (not executed):** source `VIIRS_NOAA20_NRT`; west=-125, south=32, east=-119, north=42; one day; optional start date in `YYYY-MM-DD`. These parameters come from the prototype example and are not an approved pilot or a successful retrieval.
- **Live sample / response reference:** None. No live NASA FIRMS request, HTTP response, live row count, or live parsing result has been verified in this workspace. No MAP_KEY was used for this audit.
- **Available test fixture:** The repository contains four synthetic CSV records for parser/regression tests. They are explicitly synthetic, are not NASA observations, and must not be used as sample evidence or shown as live data.
- **Missing values and quality fields:** No live response was available to assess. Optional fields and confidence representations vary by product; the application preserves source fields and leaves unavailable values absent. Product-specific quality semantics still need review against the selected source's attribute documentation.
- **Preview:** No live-data screenshot or preview is available.

## 4. Ground truth and validation

- **Target label/reference measurement:** None is defined for the current descriptive-observation product. FIRMS detections are observations, not incident labels, perimeters, or burned-area labels.
- **Independent reference:** Not acquired. Select a reference that covers the agreed pilot geography and dates (for example, suitable incident/perimeter records for a US pilot) before making detection-accuracy claims.
- **Alignment:** Not assessed. A future comparison must define spatial tolerance, temporal matching rules, event identity, and reference-perimeter uncertainty. MCD64A1 alone is not independent validation for MODIS-derived detections.
- **Leakage and sampling bias:** Satellite overpass timing, cloud/smoke obstruction, sensor footprint, geolocation uncertainty, product processing, and reference-data completeness can bias comparisons. Nearby observations from one fire event are correlated; do not randomly split individual points across train/test sets if predictive work is later added.

## 5. Proposed baseline

- **Baseline method:** Descriptive, non-ML pipeline: retrieve a bounded query, validate/normalize records, report observation counts by day/source/confidence, summarize reported FRP, and map detections. DBSCAN groupings are proximity groupings only.
- **Input features:** Acquisition time, coordinates, source/sensor, confidence, FRP, and other fields available from the selected product. Preserve product metadata and raw values.
- **Output / target:** Filtered observation points and descriptive summaries. No predicted target.
- **Evaluation metrics:** Software tests can verify parsing, filtering, and API behavior but cannot measure scientific accuracy. If reference perimeters are selected, predefine event-level precision/recall and spatial-match criteria appropriate to the reference quality.
- **Split strategy:** Not applicable to the current descriptive baseline. For future supervised work, split by fire event and preferably by time/region; avoid random point-level splits that leak observations from the same event.

## 6. Risks and limitations

- Active-fire detections can be missed or delayed due to overpass timing, clouds, smoke, canopy, fire size/temperature, and product processing; they do not establish that an incident is ongoing.
- Confidence and FRP meanings are sensor/product-specific. FRP is not burned area, fire perimeter, total fire energy, or a forecast.
- A cluster of nearby detections does not establish a single fire incident. No spread model, risk forecast, or causal attribution is implemented.
- Product-specific spatial footprint, coverage, historical availability, and quality flags must be confirmed after choosing the pilot source and dates.
- The prototype has no verified live sample and no independent perimeter validation. Tests use synthetic records and stubbed HTTP responses.
- A MAP_KEY is required for API requests. The unauthenticated prototype is intended for local use only; do not expose it publicly without authentication, rate limiting, secret management, and operational controls.
- For any future burned-area work, MCD64A1 ingestion and independent reference validation are separate, unimplemented tasks.

## 7. Recommendation

**CONDITIONAL.** The source is suitable for a bounded, descriptive observation-mapping prototype, and the offline software tests support its parsing and API behavior. The dataset audit is not a scientific validation: no live request or real sample has been verified, no pilot geography/time window is approved, and no independent reference has been selected. Do not claim incident verification, perimeter accuracy, burned area, emergency-response readiness, or predictive capability until those gaps are addressed.

## 8. Reviewer notes

**Reviewer:** Not reviewed<br>
**Review date:** Not reviewed<br>
**Required changes:**

1. Select and record the pilot area, dates, and exact FIRMS source/product.
2. With the key supplied only through the server environment, save a bounded live query's non-secret parameters, retrieval time, HTTP status, row count, schema/version fields, and parsing metrics.
3. Check source-specific field definitions, resolution, quality/confidence semantics, and attribution terms.
4. Select an independent reference appropriate to the pilot geography and define event/time/spatial matching before reporting validation metrics.
5. Reassess the verdict after the live sample and reference review.
