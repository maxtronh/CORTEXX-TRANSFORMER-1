# Air Quality Intelligence

- **Owner:** Manoj
- **Wave:** 1
- **Initial candidate sources:** Aura/OMI, MODIS aerosol and ground monitoring
- **Status:** Conditional desk data audit completed; no product sample, pilot region, or ground-monitor match verified.

## Problem statement
Assess whether satellite atmospheric indicators can be summarized and compared with independent ground-monitor observations for a defined pollutant, region, and time period. A satellite column measurement or aerosol optical depth is not itself a surface concentration.

## Intended output
Product-specific satellite indicators with acquisition time, units, quality flags, coverage, and missingness; any later surface-concentration estimate requires aligned ground references and independent validation.

## First task
The conditional desk audit is recorded in [DATA_AUDIT.md](../../submissions/manoj-air-quality/DATA_AUDIT.md), and candidate sources are listed in `../../data_registry/DATASET_REGISTER.csv`. Selecting a pollutant and pilot region, retrieving product samples, and matching a ground-monitor reference remain pending.

## Validation
Identify independent reference data before training any predictive model.
