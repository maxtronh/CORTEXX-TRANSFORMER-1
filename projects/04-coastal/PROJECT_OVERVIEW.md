# PROJECT_OVERVIEW.md — Coastal Intelligence

## Project Mission

To support shoreline change measurement and coastal analysis using Landsat, MODIS, and supporting tide/coastline data, providing data for coastal researchers and policy makers.

## Project Owner

**Sumit**

## Real-World Problem

Shoreline change and coastal analysis require reliable observations of coastline position and change rates. Satellite-based earth observation provides a means to detect shoreline position over time, but these observations must be clearly distinguished from coastal erosion forecast or prediction models.

## Input and Output

### Input

- Landsat optical satellite imagery (for shoreline extraction)
- MODIS imagery (for broad-scale coastal monitoring)
- Supporting tide/coastline data (external sources)
- Geographic coastline segment and date range

### Output

- Mapped shoreline positions with confidence levels
- Shoreline change rate analysis (rate of change over time)
- Comparison with independent shoreline survey data
- Temporal series of shoreline positions

## Scope and Boundaries

### Scope

- Shoreline change measurement using satellite imagery
- Historical shoreline position analysis
- Temporal series of shoreline positions
- Comparison with independent shoreline survey data

### Boundaries

- Shoreline observations are just that — observations of shoreline position at a point in time
- Do not present shoreline change as erosion forecast or prediction
- Do not infer erosion rates without proper statistical analysis accounting for measurement error
- Data limited to available satellite imagery and tide data

## Current Implementation Status

- **Dataset Audit**: Planned (not yet completed)
- **Feasibility Verdict**: Planned — to be determined after dataset investigation
- **API Client**: Not yet implemented
- **Baseline Prototype**: Not yet implemented
- **Status**: Ready for dataset audit and feasibility investigation

## Scientific Problem

To support shoreline change measurement and coastal analysis using Landsat, MODIS, and supporting tide/coastline data, with full documentation of:
- What each satellite product can measure regarding shoreline position
- What each product cannot measure
- Independent shoreline survey data for validation
- Limitations of satellite-derived shoreline indicators

## Problem Statement

To support shoreline change measurement and coastal analysis using Landsat, MODIS, and supporting tide/coastline data for selected geography and time period, with full documentation of:
- What each satellite product can measure regarding shoreline position
- What each product cannot measure
- Independent shoreline survey data for validation
- Limitations of satellite-derived shoreline indicators

## Intended Output

To be finalized; clearly distinguish observation, indicator, model estimate and forecast.

*Currently*: Mapped shoreline positions with confidence rates, shoreline change rates, and comparison with independent survey data.

## First Task (Planned)

Complete the dataset audit in `../../submissions/DATA_AUDIT_TEMPLATE.md` and update `../../data_registry/DATASET_REGISTER.csv`.

*Planned: Dataset audit to investigate Landsat, MODIS, and tide data availability and feasibility for shoreline change measurement.*

## Validation (Planned)

Identify independent reference data before any analysis.

*Planned: Independent shoreline survey data to be identified and documented.*

## Key Datasets (Planned)

| Provider | Dataset/Product | Temporal Coverage | Spatial Resolution |
|----------|----------------|-------------------|-------------------|
| Landsat | Shoreline extraction | Scene-dependent | 30 m |
| MODIS | Coastal monitoring | Depends on overpass | Product-specific |
| Tide/Coastline Data | External sources | Varies by source | Varies by source |

## Risks and Limitations (Planned)

*To be documented after dataset investigation.*

## References (Planned)

*To be documented after dataset investigation.*

## Development Roadmap (Planned)

- Phase 1: Dataset audit and feasibility investigation
- Phase 2: Baseline prototype for shoreline change measurement
- Phase 3: Prototype enhancement with independent validation
- Phase 4: Documentation and handoff