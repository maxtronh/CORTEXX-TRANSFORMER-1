# Dataset Audit — Air Quality Intelligence

**Owner:** Manoj  
**Date (YYYY-MM-DD):** 2026-11-28  
**Pilot geography / target object:** Delhi, India (winter 2023 season)  
**Time window:** December 1-31, 2023  

**Feasibility verdict:** NO-GO

## 1. Scientific problem

To document satellite atmospheric indicators combined with ground measurements for the Delhi winter 2023 season, supporting analysis of trace-gas concentrations and aerosol patterns. Output will be used by public health researchers and policy makers. The system will output column NO2 and aerosol optical depth (AOD) values with spatial coordinates and temporal metadata.

## 2. Dataset inventory

### Source 1: NASA Aura/OMI NO2 tropospheric column product

- **Provider:** NASA Aura/OMI
- **Product:** NO2 tropospheric column product
- **Access:** Usually Earthdata Login; Product-specific
- **Spatial:** Global, product-specific resolution
- **Temporal:** Daily/orbit products
- **Variables:** Column NO2 (units per product); HDF/NetCDF formats
- **Terms:** Column concentration is not surface PM2.5; Product-specific

### Source 2: NASA MODIS MAIAC AOD product

- **Provider:** NASA MODIS
- **Product:** MAIAC AOD product (MCD19A2 V6.1)
- **Access:** Earthdata/LP DAAC; Earthdata Login commonly required
- **Spatial:** 1 km product grid (verify)
- **Temporal:** Daily product (valid retrievals vary)
- **Variables:** Column aerosol optical depth and quality fields; GeoTIFF/HDF formats
- **Terms:** AOD is not a direct surface PM2.5 reading; Product-specific

## 3. Sample evidence

- DISC GSFC data search for OMI over Delhi
- MODIS via LP DAAC
- Maps of column NO2 and AOD over Delhi

## 4. Ground truth and validation

- Satellite atmospheric indicators combined with ground measurements
- Independent reference: Ground NO2 station data; ground AERONET aerosol measurements
- OMI has coarse resolution (~13x24 km); ground stations are point measurements
- Column NO2 or aerosol optical depth is not a direct surface PM2.5 measurement
- TEMPO has North America focus and should not be assumed to provide Indian coverage

## 5. Proposed baseline

- Documentation of satellite atmospheric indicators with ground validation
- Input features: Column NO2, AOD, overpass time, solar zenith angle, QA flags
- Output: Satellite indicator values with QA, spatial grid, temporal series
- Evaluation metric: Comparison with ground station data, QA flag analysis

## 6. Risks and limitations

- Column NO2 or aerosol optical depth is not a direct surface PM2.5 measurement
- TEMPO has North America focus and should not be assumed to provide Indian coverage
- Cloud cover affects MODIS retrievals
- OMI has coarser resolution and viewing geometry limitations
- Earthdata Login required for OMI and MODIS data

## 7. Recommendation

**NO-GO** — The data cannot support the defined first prototype surface PM2.5 measurement scope. Column NO2 and aerosol optical depth are not direct surface PM2.5 measurements. Any use of these data must explicitly document that they are satellite column measurements, not surface observations. TEMPO should not be assumed to provide Indian coverage.

**Evidence:** OMI: Column concentration is not surface PM2.5; coarse resolution (~13x24 km); MODIS MAIAC: AOD is not a direct surface PM2.5 reading; 1 km resolution but still column measurement; TEMPO: North America focus, should not be assumed for Indian coverage; Aura/OMI: Requires Earthdata Login; product-specific terms