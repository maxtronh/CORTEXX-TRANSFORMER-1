# PROBLEM_STATEMENT.md — Flood Intelligence

## Problem Definition

To map flood extent and support flood activity analysis using MODIS, Landsat, and GPM data for selected geographies and time periods, with full documentation of what each satellite product can measure regarding flood extent and what it cannot.

## Why the Problem Exists

Flood monitoring and analysis require reliable observations of flood extent, but satellite-derived flood extent products are often misrepresented as flood forecast or prediction models. Clear distinction must be made between:
- What was observed (flood extent at time of satellite overpass)
- What can be inferred (flood duration, recurrence probability)
- What cannot be inferred (future flood behavior, flood forecast)

## Existing Approaches

- MODIS flood extent products: Provide binary (flood/water) or probabilistic flood extent maps
- Landsat optical imagery: Can map flood extent when clouds are absent, but limited by cloud cover
- GPM precipitation data: Provides rainfall accumulation that can be correlated with flood extent
- Previous approaches have not consistently documented the distinction between flood extent observations and flood forecast models

## Proposed Solution

To create a documented, reproducible system that:
1. Fetches flood-related data from multiple satellite sources for selected geography and time period
2. Records flood extent observations with confidence levels and timing
3. Distinguishes observations from any predictive models or forecasts
4. Provides spatial mapping of flood distribution with associated confidence
5. Documents known limitations and coverage gaps
6. Compares with independent flood perimeter records where available

## Expected Practical Value

- Reproducible flood extent mapping for scientific research
- Quantitative analysis of flood extent and duration with associated confidence
- Support for emergency response planning through documented observation patterns
- Foundation for future model development (separated from observation data)

## Assumptions

- Satellite-derived flood extent products accurately reflect observed flooded areas within sensor limitations
- Independent flood perimeter records provide valid reference for validation
- Selected geography and time period have sufficient satellite coverage
- Independent reference data is available for the selected geography and time period

## Practical Value

- Reproducible flood extent observation data for research purposes
- Quantitative metrics: flood extent area, duration, confidence levels, precipitation accumulation
- Spatial maps of flood distribution with associated confidence levels
- Clear documentation of what data represents (observation vs. inference vs. model)
- Foundation for future model development separated from observation data

## Problem Statement

Map flood extent and support flood activity analysis using MODIS, Landsat, and GPM data for selected geographies and time periods, with full documentation of:
- What constitutes a flood extent observation (satellite-detected flooded area)
- What can be derived from observations (extent area, duration, precipitation correlation)
- What cannot be inferred (flood forecast, future flood behavior, recurrence intervals)
- How independent reference data (flood perimeters) relates to the observations
- All limitations, coverage gaps, and authentication requirements

## Practical Value (Reiteration)

The practical value lies in creating a reproducible, documented system for flood observation analysis that clearly separates observations from any predictive models or forecasts, enabling proper scientific use of the data without misrepresentation of capabilities.

## Assumptions (Reiteration)

- Satellite-derived flood extent products accurately reflect observed flooded areas within sensor limitations
- Independent flood perimeter records provide valid reference for validation
- Selected geography and time period have sufficient satellite coverage
- Independent reference data exists for the selected geography and time period for validation