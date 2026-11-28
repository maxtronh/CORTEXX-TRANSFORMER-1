# Day 1 — Start Here

## Team-wide setup

- [ ] Agree on repository name and create a private/public GitHub repository according to team preference.
- [ ] Add the four members as collaborators.
- [ ] Put this starter kit in the repository root.
- [ ] Confirm Python version and create local virtual environments.
- [ ] Confirm branch naming and pull-request review rules.
- [ ] Agree on a pilot geography/date window for each Wave 1 project.

## Individual assignments

### Manthan — NEO Analytics
- [ ] Read the JPL SBDB API documentation.
- [ ] Read the JPL Close Approach Data API documentation.
- [ ] Fetch a small sample for one named small body and one Earth close-approach query.
- [ ] Record fields, units, epoch, uncertainties, API version and missing values.
- [ ] Explain why orbit/close-approach analytics are not the same as training an impact-prediction model.

### Yugwardhan — Wildfire Intelligence
- [ ] Read NASA FIRMS active-fire product documentation.
- [ ] Select a small region and short date range.
- [ ] Obtain a small MODIS or VIIRS sample through an allowed access route.
- [ ] Record sensor, product/collection, confidence, acquisition time, coordinates and fire-radiative-power fields where provided.
- [ ] Document that active-fire detections are observations, not a future fire-spread label.

### Sumit — Agricultural Intelligence
- [ ] Compare NASA POWER, SMAP and MODIS vegetation products for one pilot area.
- [ ] Record variables, units, grid/pixel resolution, revisit/temporal cadence and date coverage.
- [ ] Check access/authentication requirements for each candidate product.
- [ ] Identify a possible independent crop/ground reference dataset; do not assume NASA weather/vegetation data alone provides crop yield labels.

### Manoj — Air Quality Intelligence
- [ ] Identify suitable NASA atmospheric products (for example Aura/OMI trace-gas columns and MODIS aerosol products).
- [ ] Record what each product measures and its spatial/temporal coverage.
- [ ] Identify an independent ground air-quality source for validation in the chosen pilot area.
- [ ] Explicitly document that column NO2 or aerosol optical depth is not a direct surface PM2.5 measurement.

## End-of-day submission

Each member submits:
1. Completed `submissions/DATA_AUDIT_TEMPLATE.md`.
2. At least one small sample or reproducible API query, where access permits.
3. Updated entries in `data_registry/DATASET_REGISTER.csv`.
4. A short feasibility verdict: GO / CONDITIONAL / NO-GO with reasons.
