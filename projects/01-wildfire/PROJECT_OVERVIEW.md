# PROJECT_OVERVIEW.md — Wildfire Intelligence

## Project Mission

To map active-fire observation patterns and historical fire activity using NASA FIRMS MODIS/VIIRS data, supporting environmental researchers and emergency responders in understanding fire occurrence patterns and distribution.

## Real-World Problem

Wildfire monitoring and analysis require reliable, timely observations of active fire locations. NASA FIRMS provides near-real-time active-fire detections, but these are observations, not forecasts of fire spread. Understanding fire distribution, frequency, and radiative power is essential for environmental science and emergency response planning.

## Expected Users

- Environmental researchers studying fire ecology and climate impacts
- Emergency responders and fire management agencies
- Policy makers developing fire risk mitigation strategies
- Academic researchers in geospatial ecology

## Project Owner

**Yugwardhan**

## Input and Output

### Input

- NASA FIRMS MODIS/VIIRS active fire detections
- Geographic bounding box and date range
- Fire confidence levels and FRP (Fire Radiative Power) values where provided

### Output

- Spatial polygons of fire perimeters with associated confidence levels
- Fire radiative power (FRP) values per detection
- Temporal fire frequency analysis per region
- Mapped fire distribution patterns

## Scope and Boundaries

### Scope

- Active-fire detection mapping using NASA FIRMS data
- Historical fire activity analysis for selected periods
- Spatial and temporal pattern analysis
- Confidence-based filtering and quality assessment

### Boundaries

- Active-fire detections are observations, not fire-spread forecasts
- Do not present experimental outputs as official NASA products
- Do not infer fire spread or future fire behavior from detections
- Data limited to NRT (near-real-time) and science product timeframes

## Current Implementation Status

- **Dataset Audit**: Completed — NASA FIRMS MODIS/VIIRS active fire detections (see submissions/wildfire-intelligence.md)
- **Feasibility Verdict**: GO — data supports fire observation mapping prototype
- **API Client**: Not yet implemented (planned for future wave)
- **Baseline Prototype**: Not yet implemented (planned for future wave)
- **Status**: Dataset feasibility audited; ready for baseline prototype development

## Scientific Problem (Detailed)

To map the spatial and temporal distribution of active-fire observations derived from NASA satellite sensors (MODIS and VIIRS). The problem distinguishes between:
- **Observation**: What the satellite detected (active fire pixel)
- **Indicator**: Derived metrics (fire frequency, mean FRP, confidence levels)
- **Model Estimate**: Any predictive model outputs (not yet implemented)
- **Forecast**: Future fire spread predictions (not part of this project)

The project focuses on observation and indicator data, not forecast or model estimation.

## Problem Statement (Existing)

*To be finalized after scientific and user-need research.*

*Currently: Active-fire observation mapping and historical activity analysis using NASA FIRMS MODIS/VIIRS data.*

## Intended Output (Existing)

*To be finalized; clearly distinguish observation, indicator, model estimate and forecast.*

*Currently: Mapped fire perimeters with confidence levels, FRP values, and temporal fire frequency analysis.*

## First Task (Existing)

Complete the dataset audit in `../../submissions/DATA_AUDIT_TEMPLATE.md` and update `../../data_registry/DATASET_REGISTER.csv`.

*Completed: Dataset audit submitted and DATASET_REGISTER.csv updated.*

## Validation (Existing)

Identify independent reference data before training any predictive model.

*Completed: Independent fire perimeter records identified as reference data.*

## Key Datasets

| Provider | Dataset/Product | Temporal Coverage | Spatial Resolution |
|----------|----------------|-------------------|-------------------|
| NASA FIRMS | MODIS/VIIRS active fire detections | Daily (NRT), 16-day (science) | 1 km (MODIS), 375 m (VIIRS) |

## Risks and Limitations (Existing)

- Active-fire detections are observations, not fire-spread forecasts
- Cloud cover reduces detection capability
- NRT data has lower quality than science-quality products
- Spatial bias toward detected fires (cloud cover, satellite overpass constraints)

## References (Existing)

- NASA FIRMS: https://firms.modaps.eosdis.nasa.gov/
- MODIS product: https://lpdaac.usgs.gov/products/mod13q1v061/
- VIIRS product: https://firms.modaps.eosdis.nasa.gov/