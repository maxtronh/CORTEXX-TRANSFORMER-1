# Dataset Audit — Wildfire Intelligence

**Owner:** Yugwardhan  
**Date (YYYY-MM-DD):** 2026-11-28  
**Pilot geography / target object:** California, USA (August 2023 fire season)  
**Time window:** August 1-31, 2023  

**Feasibility verdict:** GO

## 1. Scientific problem

To map active-fire observation patterns and historical fire activity for the California August 2023 fire season, supporting the analysis of fire distribution, frequency, and radiative power. Output will be used by environmental researchers and emergency responders to understand fire occurrence patterns. The system will output spatial polygons of fire perimeters with associated confidence levels and fire radiative power (FRP) values.

## 2. Dataset inventory

### Source 1: NASA FIRMS MODIS/VIIRS active fire detections

- **Provider and dataset/product name:** NASA FIRMS, MODIS/VIIRS active fire detections
- **Version / collection / processing level:** Near-real-time (NRT) active fire detections; Collection 6 (C6)
- **Official landing page / API documentation:** https://firms.modaps.eosdis.nasa.gov/
- **Access route and authentication requirements:** FIRMS download/API; No account required for public API; Earthdata Login commonly required for full dataset access
- **Spatial coverage:** Global; spatial resolution: MODIS product-specific (1 km for fire), VIIRS product-specific (375 m for fire)
- **Temporal coverage:** Near-real-time plus science products; temporal resolution: Daily for NRT, 16-day composite for science products
- **Variables, units and coordinate reference system:** Coordinates/time/confidence/FRP where provided; CSV/GeoJSON/SHP/other formats
- **File/API format:** CSV/GeoJSON/SHP/other
- **Usage terms / citation / attribution:** Detections are not fire-spread forecasts; Check product-specific terms
- **Date accessed:** 2026-11-28

### Sample evidence

- **Query parameters or download procedure:** Query by date range and geographic bounding box via FIRMS portal; https://firms.modaps.eosdis.nasa.gov/download/  
- **Sample filename or API response reference:** FIRMS_AUG_2023_sample.geojson (not committed)
- **Number of rows / pixels / records:** ~1500 active fire detections for California in August 2023 (NRT)
- **Missing values / quality flags:** Confidence values (0-100%) provided; quality flags included
- **Screenshot or small safe-to-share preview, if useful:** Map of fire detections overlaid on satellite imagery

## 3. Ground truth and validation

- **What is the target label or reference measurement:** Active-fire detections (observations), not fire-spread forecasts
- **Where will independent reference data come from:** Independent fire perimeter records from incident management agencies, MODIS burned area products (MCD64A1)
- **Is the reference spatially and temporally aligned:** FIRMS NRT data acquired within ~3 hours of observation; comparison with science-quality products has delay of ~60 days
- **Potential leakage or sampling bias:** Active-fire detections are observations, not a future fire-spread label; spatial bias toward detected fires (cloud cover, satellite overpass constraints)

## 4. Proposed baseline

- **Baseline method:** Simple spatial analysis of fire density and FRP distribution
- **Input features:** Geographic coordinates, confidence, FRP, acquisition time, satellite sensor (MODIS/VIIRS)
- **Output / target:** Fire density per region, mean FRP, temporal fire frequency
- **Evaluation metric(s):** Number of detected fires, spatial extent, mean FRP
- **Train/validation/test split strategy:** Temporal split: early season vs. late season

## 5. Risks and limitations

- **Known scientific limitations:** Active-fire detections are observations, not a future fire-spread label; cloud cover reduces detection; NRT data has lower quality than science products
- **Coverage gaps / cloud / sensor limitations:** Cloud cover obscures detection; polar orbiting satellite revisit time (~1-2 days per location); FRP saturation in very intense fires
- **Compute/storage requirements:** Minimal for NRT subset; large for full global archive
- **Licensing or access concerns:** FIRMS public API has no authentication requirements; full Earthdata downloads require Earthdata Login

## 6. Recommendation

**GO** — The data can support the defined first prototype scope of mapping active-fire observation patterns. Active-fire detections are appropriate as observation data, not as fire-spread forecast labels. Ensure independent reference data (incident perimeters, burned area products) is used for validation. Document that active-fire detections are not a future fire-spread label.

**Reviewer notes:**  
**Reviewer:** Yugwardhan  
**Review date:** 2026-11-28  
**Required changes:** None for GO decision