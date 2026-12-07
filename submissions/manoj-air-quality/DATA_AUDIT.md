# Dataset Audit — Air Quality Intelligence

**Owner:** Manoj<br>
**Date (YYYY-MM-DD):** 2026-12-07<br>
**Pilot geography / target pollutant:** Not selected. The target pollutant, averaging period, and pilot region must be agreed before selecting satellite products and ground monitors.<br>
**Time window:** Not selected. Satellite overpass/valid-retrieval dates and monitor averaging periods must be aligned for the chosen study.<br>
**Feasibility verdict:** CONDITIONAL

## 1. Scientific problem

- **Question:** Can satellite atmospheric observations be summarized and compared with independent ground-monitor measurements for a defined pollutant, region, and time period?
- **Users:** Environmental researchers and scientific reviewers.
- **Output:** Product-specific satellite indicators with acquisition time, quality flags, units, and coverage; optionally, matched statistical comparisons to ground measurements. A satellite column measurement or aerosol optical depth (AOD) is not itself a surface concentration.
- **Target:** Not defined. Choose a pollutant and averaging period before considering any estimate of surface concentration.

## 2. Dataset inventory

### NASA Aura/OMI — candidate atmospheric product, exact collection not pinned

- **Provider/product:** NASA Aura Ozone Monitoring Instrument (OMI); a tropospheric NO2 column product is one candidate from the registry.
- **Official portal:** [NASA GES DISC](https://disc.gsfc.nasa.gov/). Exact product short name, collection/version, processing level, grid, units, QA criteria, and access route were not retrieved/verified in this audit.
- **Access:** Product-specific Earthdata/GES DISC services; verify current authentication and download requirements.
- **Coverage/resolution:** Product and orbit/gridded level dependent. Swath coverage, overpass sampling, cloud screening, and row-anomaly/quality conditions can affect usable observations; verify for the selected product.
- **Variables/units:** Candidate tropospheric NO2 vertical column, not near-surface NO2 or PM2.5. Use product-defined units, averaging kernel/air-mass metadata, and QA flags.
- **Format:** Product-specific; verify before downloading.
- **Sample status:** No product sample or live query acquired.

### NASA MODIS MAIAC MCD19A2 v061 — candidate aerosol product

- **Provider/product:** NASA/LP DAAC MCD19A2 Version 6.1 MAIAC daily aerosol optical depth product.
- **Official product page:** [MCD19A2 v061](https://lpdaac.usgs.gov/products/mcd19a2v061/). The catalog page could not be retrieved in this audit environment; verify current metadata, bands, scaling, QA, projection, and access before acquisition.
- **Candidate characteristics:** The registry lists a nominal 1 km product grid and daily product cadence; actual valid retrievals vary with cloud, surface, and quality screening. Confirm against the selected granule/product guide.
- **Variables/units:** AOD and product-specific QA fields; AOD is a dimensionless column optical measure, not a direct ground-level PM2.5 reading.
- **Access/format:** LP DAAC/Earthdata product-specific download and authentication; verify current format and terms.
- **Sample status:** No downloaded granule or QA summary.

### Independent ground reference — US EPA Air Quality System (AQS), if geography fits

- **Provider/product:** US EPA Air Quality System ambient pollution monitor data.
- **Official source:** [EPA AQS](https://www.epa.gov/aqs). The page describes ambient pollution data collected by EPA, state, local, and tribal agencies, with monitor metadata and QA/QC information. Accessed 2026-12-07.
- **Access:** EPA documents pre-generated data files and an API; check current registration/API credentials and pollutant-specific retrieval procedure before use.
- **Coverage/resolution:** United States monitor locations only; station and time coverage vary by pollutant and monitor. Not a global reference and not spatially continuous.
- **Variables/units:** Pollutant-specific measured concentrations, units, averaging intervals, method, station metadata, and QA/QC flags; verify chosen monitor records.
- **Sample status:** No AQS records or monitor matched to satellite observations.

## 3. Sample evidence

- **Query/download procedure:** None executed. A reproducible request must specify exact OMI/MODIS product and collection, spatial/temporal subset, QA filters, and matched AQS pollutant/monitor.
- **Sample filename/API response:** None.
- **Row/pixel counts, missingness, QA:** Not measured; no live product or ground sample acquired.
- **Preview:** None.

## 4. Ground truth and validation

- **Target/reference:** Not defined. AQS ground-monitor concentration is a candidate reference only when pollutant, averaging interval, station location, and measurement QA are appropriate.
- **Independent source:** EPA AQS if the chosen region is in the United States; elsewhere, identify the appropriate national/regional monitoring agency before claiming ground validation.
- **Alignment:** Not assessed. Satellite overpass time, pixel footprint, AOD/column retrieval, monitor averaging period, and distance to station must be matched under a predeclared protocol.
- **Leakage/bias:** Monitor networks are unevenly distributed and may not represent satellite pixels. Clouds, aerosols, surface reflectance, vertical profiles, atmospheric chemistry, and meteorology affect retrievals. Satellite column NO2 and AOD are not direct surface concentrations. Avoid treating missing satellite retrievals as zero or randomly splitting adjacent pixel-time samples across train and test.

## 5. Proposed baseline

- **Baseline:** Product QA screening followed by time/space-matched descriptive comparisons and a simple statistical baseline only after the target, product, and monitor reference are selected.
- **Inputs:** One pinned OMI product and/or one pinned MAIAC collection, product QA fields, and matched ground-monitor observations.
- **Output:** Coverage-aware satellite indicator summaries; optional pollutant-specific estimate only with a defined target and independent validation set.
- **Evaluation:** First report valid-pixel/monitor match counts and missingness. If estimating surface concentration, predefine unit conversion, time averaging, spatial match, temporal holdout, and suitable regression metrics; compare against a simple baseline.
- **Split:** Not applicable to the current data audit. Future model evaluation should hold out time periods and/or geographic monitors, not randomize nearby pixel-time observations.

## 6. Risks and limitations

- No target pollutant, pilot region, satellite product version, or ground-monitor match has been selected.
- OMI vertical-column products and MODIS AOD are indirect atmospheric measurements and cannot be relabeled as surface PM2.5.
- Cloud screening, valid-retrieval gaps, overpass time, aerosol type, vertical profiles, and surface conditions can bias satellite/ground comparisons.
- AQS is US-only and monitor coverage is spatially uneven; use another authoritative network for non-US pilots.
- No live sample, access check, QA analysis, or independent validation has been completed.
- Product and AQS access, data-use/attribution terms, version, units, and quality filters must be verified before analysis.
- No calibrated surface-concentration model is implemented or validated.

## 7. Recommendation

**CONDITIONAL.** OMI/MAIAC products are candidate satellite indicators, and EPA AQS is a documented potential independent ground reference for a US pilot. Exact products, pollutant, region, temporal matching, sample data, QA filters, and ground stations remain unverified. Proceed only after the owner selects the study scope and a small sample establishes coverage and compatible measurement definitions. Do not claim surface PM2.5 prediction or air-quality accuracy from satellite columns/AOD alone.

## 8. Reviewer notes

**Reviewer:** Not reviewed<br>
**Review date:** Not reviewed<br>
**Required changes:**

1. Select pilot region, pollutant, intended output, and averaging period.
2. Pin OMI/MAIAC products and collections; verify metadata, QA, units, scale factors, and access.
3. Retrieve a small satellite sample and pollutant-specific AQS/ground sample; record query, retrieval dates, counts, and missingness.
4. Define station-to-pixel/time alignment and independent temporal/geographic validation.
5. Reassess feasibility after sample and matching review.
