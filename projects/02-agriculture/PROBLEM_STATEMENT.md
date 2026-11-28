# PROBLEM_STATEMENT.md — Agricultural Intelligence

## Problem Definition

To monitor vegetation and soil-moisture conditions for the Central Valley, California, 2023 corn growing season using NASA POWER, SMAP, and MODIS data, with full documentation of what each satellite product measures and its limitations.

## Why the Problem Exists

Agricultural analysts need reliable monitoring of vegetation health and soil-moisture conditions, but no single NASA data source provides all needed agricultural indicators. NASA POWER provides meteorological variables, SMAP provides soil moisture, and MODIS provides vegetation indices. Each has limitations and none alone can support crop-yield labels.

## Existing Approaches

- NASA POWER API: provides agro-meteorological variables via public API (no account for many endpoints)
- NASA SMAP: provides soil moisture products via Earthdata Login
- NASA MODIS: provides vegetation indices (NDVI/EVI) via Earthdata Login
- Previous approaches have not consistently documented the limitations of each data source for agricultural analysis

## Proposed Solution

To create a documented, reproducible system that:
1. Fetches data from three NASA sources (POWER, SMAP, MODIS) for the Central Valley, California
2. Records variable measurements, units, resolution, and coverage for each source
3. Documents what each product can and cannot measure
4. Identifies independent ground reference data needed for validation
5. Explicitly states that NASA data alone does not provide crop-yield labels

## Expected Practical Value

- Reproducible documentation of satellite-derived vegetation and soil-moisture conditions
- Quantitative metrics: NDVI/EVI statistics, soil moisture anomalies, weather variable time series
- Clear identification of limitations and required ground truth
- Foundation for future model development with proper separation of observation and inference

## Assumptions

- NASA POWER data accurately reflects meteorological conditions for the specified grid cell
- SMAP soil moisture data reflects near-surface soil moisture within product resolution limits
- MODIS NDVI/EVI values correlate with vegetation health at the pixel level
- Independent ground reference data exists for the selected geography for validation

## Practical Value

- Reproducible documentation of satellite-derived vegetation and soil-moisture conditions for the Central Valley, California
- Quantitative metrics: NDVI/EVI statistics, soil moisture anomalies, weather variable time series
- Clear identification of what each satellite product can and cannot measure
- Explicit statement that NASA data alone does not provide crop-yield labels
- Foundation for future model development with proper separation of observation and inference

## Problem Statement

To monitor vegetation and soil-moisture conditions for the Central Valley, California, 2023 corn growing season (May 1 - August 31) using NASA POWER, SMAP, and MODIS data, with full documentation of:
- What each satellite product measures (and does not measure)
- Spatial and temporal resolution of each product
- Independent ground reference data needed for validation
- Limitations of satellite-derived indicators for agricultural analysis
- Explicit documentation that NASA data alone does not provide crop-yield labels

## Practical Value (Reiteration)

The practical value lies in creating a reproducible, documented system for agricultural intelligence that clearly separates satellite indicators from ground truth, enabling proper scientific use of the data without misrepresentation of capabilities. The CONDITIONAL verdict requires: (1) identification of an independent crop/ground reference dataset, and (2) explicit documentation that NASA data alone does not provide crop-yield labels.

## Assumptions (Reiteration)

- NASA POWER data accurately reflects meteorological conditions for the specified 0.5° grid cell
- SMAP soil moisture data reflects near-surface soil moisture within product resolution limits (~36 km)
- MODIS NDVI/EVI values correlate with vegetation condition at the pixel level
- Independent ground reference data exists for the Central Valley, California geography for validation purposes