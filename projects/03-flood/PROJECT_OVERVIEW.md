# PROJECT_OVERVIEW.md — Flood Intelligence

## Project Mission

To map flood extent and support flood activity analysis using MODIS, Landsat, GPM, and elevation data for selected geographies and time periods, supporting flood researchers and emergency responders.

## Project Owner

**Yugwardhan**

## Real-World Problem

Flood monitoring and analysis require reliable observations of flood extent and duration. Satellite-based earth observation provides a means to detect flooding, but these observations must be clearly distinguished from flood forecast or prediction models. The problem exists because satellite-derived flood extent products are often misrepresented as predictive models.

## Input and Output

### Input

- MODIS flood extent products
- Landsat optical satellite imagery
- GPM (Global Precipitation Measurement) precipitation data
- Elevation/depth data
- Geographic bounding box and date range for selected flood event

### Output

- Mapped flood extent polygons with confidence levels
- Temporal flood duration analysis
- Precipitation accumulation where available
- Comparison with independent flood perimeter records

## Scope and Boundaries

### Scope

- Flood extent mapping using multiple satellite sensors
- Flood duration analysis for selected events
- Precipitation analysis using GPM data
- Comparison with independent flood perimeter records

### Boundaries

- Flood extent observations are just that — observations of flooded areas at a point in time
- Do not present flood extent data as flood forecast or prediction
- Do not infer flood duration or recurrence intervals without independent statistical analysis
- Data limited to available satellite overpasses and sensor capabilities

## Current Implementation Status

- **Dataset Audit**: Planned (not yet completed)
- **Feasibility Verdict**: Planned — to be determined after dataset investigation
- **API Client**: Not yet implemented
- **Baseline Prototype**: Not yet implemented
- **Status**: Ready for dataset audit and feasibility investigation

## Scientific Problem

To map flood extent and support flood activity analysis using multiple satellite sensors (MODIS, Landsat, GPM), with full documentation of:
- What each satellite product can measure regarding flood extent
- Spatial and temporal resolution of each product
- Independent flood perimeter records for validation
- Limitations of satellite-derived flood extent indicators

## Problem Statement

To map flood extent and support flood activity analysis for selected geographies and time periods using MODIS, Landsat, and GPM data, with full documentation of:
- What each satellite product can measure regarding flood extent
- What each product cannot measure (important distinction)
- Independent flood perimeter data for validation
- Limitations of satellite-derived flood extent indicators

## Intended Output

To be finalized; clearly distinguish observation, indicator, model estimate and forecast.

*Currently*: Mapped flood extent polygons with confidence levels, precipitation accumulation, and comparison with independent reference data.

## First Task (Planned)

Complete the dataset audit in `../../submissions/DATA_AUDIT_TEMPLATE.md` and update `../../data_registry/DATASET_REGISTER.csv`.

*Planned: Dataset audit to investigate MODIS, Landsat, and GPM data availability and feasibility for flood mapping.*

## Validation (Planned)

Identify independent reference data before any analysis.

*Planned: Independent flood perimeter records to be identified and documented.*

## Key Datasets (Planned)

| Provider | Dataset/Product | Temporal Coverage | Spatial Resolution |
|----------|----------------|-------------------|-------------------|
| MODIS | Flood extent product | Collection-dependent | Product-specific |
| Landsat | Optical imagery | 30 m | Per scene |
| GPM | Precipitation data | Overpass-specific | ~10 km |

## Risks and Limitations (Planned)

*To be documented after dataset investigation.*

## References (Planned)

*To be documented after dataset investigation.*

## Development Roadmap (Planned)

- Phase 1: Dataset audit and feasibility investigation
- Phase 2: Baseline prototype for flood extent mapping
- Phase 3: Prototype enhancement with independent validation
- Phase 4: Documentation and handoff