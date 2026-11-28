# PROBLEM_STATEMENT.md — Wildfire Intelligence

## Problem Definition

To map active-fire observation patterns and historical fire activity for selected geographic areas and time periods using NASA FIRMS MODIS/VIIRS active-fire detections, and to distinguish these observations from fire-spread forecasts or model estimates.

## Why the Problem Exists

Satellite-based fire detection provides near-real-time observations of active fire locations, but these observations are often misrepresented as forecasts or predictive models. Clear distinction must be made between:
- What was observed (active fire detections)
- What can be inferred (fire frequency, FRP statistics)
- What cannot be inferred (fire spread, future behavior)

## Existing Approaches

- NASA FIRMS provides NRT active-fire detections via MODIS and VIIRS sensors
- Previous studies have used FIRMS data for fire ecology, climate impact analysis, and emergency response support
- Limitations of existing approaches have not been consistently documented in terms of observation vs. forecast distinction

## Proposed Solution

To create a documented, reproducible system that:
1. Fetches active-fire detections from NASA FIRMS for selected geography and date range
2. Records observation metadata (confidence, FRP, acquisition time, sensor)
3. Distinguishes observations from any predictive models or forecasts
4. Provides spatial mapping of fire distribution patterns
5. Documents known limitations and coverage gaps

## Expected Practical Value

- Reproducible fire observation mapping for scientific research
- Quantitative analysis of fire frequency and radiative power
- Support for emergency response planning through documented observation patterns
- Foundation for future model development (separated from observation data)

## Assumptions

- NASA FIRMS data accurately reflects observed fire locations within sensor limitations
- Confidence values and FRP provide quality indicators for detections
- Temporal and spatial coverage is sufficient for the selected study area and period
- Independent reference data (fire perimeters, incident records) is available for validation

## Practical Value

- Documented, reproducible fire observation data for research purposes
- Quantitative metrics: fire count, mean FRP, confidence distribution, temporal coverage
- Spatial maps of fire distribution with associated confidence levels
- Clear documentation of what data represents (observation vs. inference vs. model)

## Problem Statement

Map active-fire observation patterns using NASA FIRMS MODIS/VIIRS data for selected geographies and time periods, with full documentation of:
- What constitutes an observation (active-fire detection)
- What can be derived from observations (frequency, FRP statistics, confidence levels)
- What cannot be inferred (fire spread, future behavior, model predictions)
- How independent reference data relates to the observations
- All limitations, coverage gaps, and authentication requirements

## Practical Value (Reiteration)

The practical value lies in creating a reproducible, documented system for fire observation analysis that clearly separates observations from any predictive models or forecasts, enabling proper scientific use of the data without misrepresentation of capabilities.

## Assumptions (Reiteration)

- NASA FIRMS data faithfully represents observed fire locations within sensor constraints
- Provided confidence and FRP values are meaningful quality indicators
- Selected study area and time period have sufficient data coverage
- Independent reference data exists for the selected geography for validation purposes