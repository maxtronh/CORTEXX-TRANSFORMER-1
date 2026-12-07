# Dataset Audit — Wildfire Intelligence

**Owner:** Yugwardhan
**Updated:** 2026-12-01
**Pilot geography / target object:** California bounding-box test query; no live sample verified
**Time window:** User-selected interval of one to five days; no live sample verified.
**Feasibility verdict:** CONDITIONAL for a live-data prototype

## 1. Scientific problem

Explore the spatial and temporal distribution of NASA FIRMS MODIS/VIIRS active-fire
detections and report descriptive quantities such as detection count, confidence
categories, reported FRP, and daily counts.

The output is a collection of satellite observation points. It does not provide
confirmed incidents, fire perimeters, burned-area polygons, causes, or fire-spread
forecasts. Intended users are researchers and technical reviewers; the current prototype
is not an operational emergency-response system.

## 2. Dataset inventory

### NASA FIRMS active-fire detections

- **Provider/product:** NASA Fire Information for Resource Management System (FIRMS);
  product identifiers include MODIS and VIIRS NRT and science products.
- **Version/processing:** Product-specific. The API requires selecting a supported
  product identifier; this project does not treat all products as one collection.
- **Official references:** [FIRMS](https://firms.modaps.eosdis.nasa.gov/) and
  [Area API documentation](https://firms.modaps.eosdis.nasa.gov/api/area/).
- **Access/authentication:** The FIRMS Area API requires a FIRMS MAP_KEY. This is
  distinct from Earthdata Login requirements for other download routes. A key is not
  configured in the current environment.
- **Coverage/resolution:** Global product coverage. Spatial resolution and revisit
  characteristics depend on the sensor and selected product; do not generalize one
  value to every product.
- **Temporal coverage:** Product-dependent. NRT and science products have different
  processing and availability characteristics.
- **Variables/units:** Product-dependent CSV columns can include coordinates,
  acquisition date/time, confidence, FRP (MW), sensor, and brightness temperatures
  (K). The parser preserves source fields and represents optional values as absent when
  not supplied. Coordinates are geographic latitude/longitude.
- **Usage and attribution:** Follow the current FIRMS/product citation and terms for
  the selected data product.
- **Date checked:** 2026-12-01; API route documentation was checked, but no authenticated
  data request was made in this environment.

## 3. Sample evidence

- **Query route:** FIRMS Area API CSV endpoint using a MAP_KEY, product identifier,
  west/south/east/north bounding box, one-to-five-day range, and optional start date.
- **Live sample file/response:** None verified or committed.
- **Record count:** Not established. The previously stated estimate of approximately
  1,500 California records is unsupported by a committed response and must not be
  presented as verified evidence.
- **Synthetic test data:** `projects/01-wildfire/tests/fixtures/synthetic_firms_fixture.csv`
  is explicitly synthetic and exists only to test parsing and analysis. It is not NASA
  data and is not evidence of live API behavior.
- **Parsing tests:** Verify coordinates, UTC conversion, confidence normalization,
  duplicate handling, malformed rows, retry/cache behavior, and error-message key
  redaction using synthetic inputs and stubbed HTTP.

## 4. Ground truth and validation

- **Target:** No machine-learning target is defined. The current task is descriptive
  analysis of observations.
- **Potential references:** Independently sourced incident perimeters or agency records
  and NASA MCD64A1 burned-area products may be considered for future validation.
- **Alignment:** No reference dataset has yet been obtained or aligned to a verified
  FIRMS sample.
- **Bias/leakage:** Cloud cover, satellite overpass timing, sensor resolution, product
  processing, and confidence thresholds affect which events are detected. FIRMS points
  are not ground-truth perimeter boundaries.

## 5. Baseline

The implemented baseline is descriptive: observation counts, confidence/source
distributions, daily counts, FRP summaries for reported values, and haversine DBSCAN
groupings. No predictive model is trained. Metrics from this baseline describe the
queried observations only and are not validation scores.

## 6. Risks and limitations

- No live query has been verified because no MAP_KEY is configured.
- The project currently stores only the latest query in process memory.
- The API has no user authentication or rate limiting and is local-development only.
- MCD64A1 burned-area ingestion and independent perimeter validation are not implemented.
- NRT observations may be revised; coverage gaps and sensor/product limitations apply.
- Dashboard map tiles and the Leaflet library are served by external public services.

## 7. Recommendation

**CONDITIONAL.** Synthetic tests establish selected software behaviors, not dataset
availability or scientific validity. Before claiming a live-data milestone, configure a
MAP_KEY securely, make a small bounded request, retain non-secret query metadata and
parsing counts, inspect the returned product fields, and document the source citation.
Before reporting perimeter or burned-area accuracy, obtain and align independent
reference data.

## 8. Reviewer notes

**Required changes before live-data claims:** Verify a real query and revise this audit
with its non-secret parameters and evidence. Do not reuse the unsupported 1,500-record
estimate.
