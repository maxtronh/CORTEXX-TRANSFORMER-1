# Dataset Audit — Agricultural Intelligence

**Owner:** Sumit  
**Date (YYYY-MM-DD):** 2026-11-28  
**Pilot geography / target object:** Central Valley, California, USA (2023 corn growing season)  
**Time window:** May 1 - August 31, 2023  

**Feasibility verdict:** CONDITIONAL

## 1. Scientific problem

To monitor vegetation and soil-moisture conditions for the Central Valley corn growing season, supporting analysis of crop health and environmental stress. Output will be used by agricultural analysts and policymakers. The system will output temporal profiles of vegetation indices, soil moisture, and weather variables.

## 2. Dataset inventory

### Source 1: NASA POWER

- **Provider:** NASA POWER
- **Variables:** Agro-meteorological variables
- **Access:** API, no account for many endpoints
- **Spatial:** Global, 0.5° grid
- **Temporal:** Daily/monthly

### Source 2: NASA NSIDC/SMAP

- **Provider:** NASA NSIDC
- **Variables:** Soil moisture products
- **Access:** Earthdata Login commonly required
- **Spatial:** Global, product-specific resolution
- **Temporal:** Product-specific

### Source 3: NASA MODIS

- **Provider:** NASA MODIS
- **Variables:** Vegetation indices (NDVI/EVI)
- **Access:** Earthdata Login commonly required
- **Spatial:** 250 m resolution
- **Temporal:** 16-day composite

## 3. Sample evidence

- NASA POWER API queries for Central Valley coordinates
- SMAP data via NSIDC search
- MODIS time series charts

## 4. Ground truth and validation

- Independent crop/ground reference dataset required
- NASA data alone does not provide crop-yield labels
- Spatial resolution mismatch (0.5° grid vs. field scale)

## 5. Proposed baseline

- Statistical analysis of vegetation and soil-moisture conditioning
- Input: NDVI/EVI, soil moisture, temperature, precipitation
- Output: Vegetation condition index, soil-moisture anomaly

## 6. Risks and limitations

- MODIS vegetation index is a proxy, not crop-yield labels
- SMAP at coarse resolution (~36 km)
- Cloud cover affects optical data
- NASA POWER at 0.5° cannot resolve field-scale variations

## 7. Recommendation

**CONDITIONAL** — Data supports regional vegetation/soil-moisture monitoring but cannot support crop-yield labels without independent ground reference data. Requires: (1) identification of independent crop/ground reference dataset, (2) explicit documentation that NASA data alone does not provide crop-yield labels.

**Evidence:** NASA POWER (broad monitoring), SMAP (regional soil moisture), MODIS (proxy vegetation index, needs validation)