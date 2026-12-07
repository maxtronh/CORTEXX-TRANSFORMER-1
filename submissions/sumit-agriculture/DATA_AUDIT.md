# Dataset Audit — Agricultural Intelligence

**Owner:** Sumit<br>
**Date (YYYY-MM-DD):** 2026-12-07<br>
**Pilot geography / target object:** The existing project overview specifies California's Central Valley (approximately 36.5°-38.5° N, 119°-124° W) and corn. Treat this as the documented candidate pilot; owner confirmation and exact geometry are still required.<br>
**Time window:** The existing project overview specifies May 1-August 31, 2023. Confirm that this window represents the selected crop's growing season and that all candidate sources have usable coverage before analysis.<br>
**Feasibility verdict:** CONDITIONAL

## 1. Scientific problem

- **Question:** Can satellite and meteorological observations describe vegetation and soil-moisture conditions for the documented Central Valley corn pilot?
- **Users:** Agricultural/environmental researchers evaluating a reproducible monitoring baseline.
- **Output:** Time-aligned environmental observations and descriptive indicators, with source, product, units, quality fields, missingness, and uncertainty. This audit does not define or claim crop-yield prediction.
- **Target:** No supervised target is defined. Crop yield or field condition must not be inferred from environmental inputs without independent reference data.

## 2. Dataset inventory

### NASA POWER Daily API — weather and solar variables

- **Provider/product:** NASA Prediction Of Worldwide Energy Resources (POWER) Daily API.
- **Version/collection:** API and parameter catalog versions were not captured for a reproducible sample.
- **Official documentation:** [POWER Daily API](https://power.larc.nasa.gov/docs/services/api/temporal/daily/). Accessed 2026-12-07.
- **Access:** HTTPS API for point or regional requests. The documentation reviewed describes API requests but this audit did not verify authentication behavior for a sample.
- **Coverage/resolution:** Documentation describes a global 0.5° × 0.5° grid for regional daily data. Regional requests are limited to one parameter; actual parameter source resolution may differ. This is too coarse for field-scale claims without further evidence.
- **Temporal resolution:** Daily UTC or local solar time (LST); documented daily history is 1981-01-01 to near real time. Time standard must be explicitly requested and recorded.
- **Variables/units:** Parameter-dependent solar and meteorological time series (for example, temperature, precipitation, and radiation); choose exact names and units from the POWER parameter metadata for the selected application before use.
- **Format:** JSON, CSV, NetCDF, or ASCII for point/regional requests.
- **Terms/citation:** Cite NASA POWER, exact parameters, community, time standard, query, and retrieval date; check current service terms before redistribution.
- **Sample status:** No sample request or output retrieved for this audit. A point or regional query must be selected within the candidate pilot area and the 2023 window.

### NASA SMAP soil-moisture product — candidate, exact product not selected

- **Provider/product:** NASA Soil Moisture Active Passive (SMAP), candidate surface/root-zone soil-moisture product distributed through NSIDC.
- **Official product portal:** [NSIDC SMAP data](https://nsidc.org/data/smap). Exact product short name, collection/version, access method, grid, temporal cadence, units, and quality flags remain to be verified for the selected pilot.
- **Access:** NSIDC/Earthdata product-specific download and authentication requirements must be checked before use.
- **Coverage/resolution:** Product-dependent; do not treat a coarse satellite soil-moisture grid as field-level measurement.
- **Variables/format:** Soil-moisture retrievals and product-specific quality fields; format and scaling must be read from the selected product guide.
- **Sample status:** No exact collection or sample selected for the candidate pilot.

### MODIS MOD13Q1 vegetation-index product — candidate

- **Provider/product:** NASA/LP DAAC MODIS MOD13Q1 vegetation indices, candidate collection 6.1.
- **Official product page:** [MOD13Q1 v061](https://lpdaac.usgs.gov/products/mod13q1v061/). The catalog page could not be retrieved in this audit environment; verify the current product guide and collection metadata before acquisition.
- **Candidate characteristics:** The registry lists nominal 250 m pixels and 16-day composites; confirm the product guide, scale factors, projection, QA layers, and current availability for the selected collection.
- **Access:** LP DAAC/Earthdata product-specific access; verify account/authentication and current terms.
- **Variables/format:** NDVI/EVI and QA fields are candidate inputs; units, scale factors, and file format must be verified from the product guide before analysis.
- **Sample status:** No downloaded granule or quality-screening result for the candidate pilot and period.

### Independent crop/ground reference — not selected

- A crop/field reference is required before making yield, crop-condition, or model-accuracy claims. For the documented US pilot, USDA NASS statistics or locally available field observations may be investigated, but geographic level, corn/2023 coverage, access, and alignment must be confirmed. County-level statistics are not field-level labels.

## 3. Sample evidence

- **Query/download procedure:** None executed. The POWER API documentation includes point and regional request examples; exact coordinates within the candidate Central Valley extent, parameters, period, and time standard remain undecided.
- **Sample filename/API response:** None.
- **Record count/missingness/quality:** Not measured; no data sample was acquired.
- **Preview:** None.

## 4. Ground truth and validation

- **Target/reference:** The documented first output is descriptive vegetation, soil-moisture, and weather condition monitoring, not yield prediction. Crop yield, field condition, and soil moisture are different targets and need different references.
- **Independent source:** Not selected. Candidate sources include field observations or an appropriate agricultural statistics/reference programme after geography and crop are chosen.
- **Alignment:** Not assessed. Confirm the 2023 corn calendar, planting/harvest dates, field/county geometry, observation time, and MODIS compositing window for the Central Valley.
- **Leakage/bias:** Environmental products and crop statistics can have different spatial support and temporal aggregation. Weather/vegetation inputs alone do not provide yield labels. Cloud, crop mix, irrigation, management, and missing reference coverage may bias comparisons. Do not randomly split observations from the same field/year between train and test.

## 5. Proposed baseline

- **Baseline:** Start with quality-screened time-series summaries and seasonal comparisons for one named crop/region; do not begin with a yield model.
- **Inputs:** Selected POWER parameters, one pinned SMAP product if fit for purpose, and MOD13Q1 vegetation/QA observations if product metadata and access are verified.
- **Output:** Descriptive vegetation and soil-moisture condition indicators with units, provenance, coverage, and missingness.
- **Evaluation:** Validate units and time alignment, compare against independent field/ground references where available, and report data coverage and uncertainty. No accuracy metric is justified until a target and reference are defined.
- **Split:** Not applicable to a descriptive baseline. Future prediction must split by field/region and growing season, with time-respecting holdout to prevent leakage.

## 6. Risks and limitations

- The Central Valley/corn/2023 pilot is documented in the project overview but requires owner confirmation and exact geometry. Exact POWER parameters, SMAP product, and MODIS collection are not pinned.
- POWER's documented 0.5° regional grid is coarse relative to individual fields; do not imply field-scale weather measurement.
- SMAP soil-moisture products have product-specific spatial support, retrieval limitations, and quality flags; values are not field measurements.
- MODIS vegetation indices are composited proxies affected by cloud/QA filtering, phenology, mixed pixels, and scale factors.
- No real sample, independent crop reference, or access/authentication test was completed.
- Data availability, licensing/attribution, and product versions must be rechecked at acquisition time.
- No crop-yield or field-condition model is implemented or validated.

## 7. Recommendation

**CONDITIONAL.** Official POWER documentation supports a candidate daily weather/solar input, and NASA SMAP/MODIS products are plausible candidates for regional environmental monitoring. The project overview documents a Central Valley corn pilot for May-August 2023, but owner confirmation, exact geometry, parameters, product versions, samples, and an independent reference remain outstanding. Proceed only to a small, reproducible data-feasibility sample after confirming those details. Do not report yield prediction or field-level accuracy.

## 8. Reviewer notes

**Reviewer:** Not reviewed<br>
**Review date:** Not reviewed<br>
**Required changes:**

1. Confirm the documented Central Valley corn pilot, 2023 time window, exact geometry, and measurable output.
2. Pin POWER parameters/time standard and exact SMAP/MODIS product collections.
3. Retrieve small samples; record queries, versions, units, QA, row/pixel counts, and missingness.
4. Identify an independent reference at compatible spatial and temporal resolution.
5. Reassess feasibility after sample and reference review.
