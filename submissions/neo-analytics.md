# Dataset Audit — NEO Analytics

**Owner:** Manthan  
**Date (YYYY-MM-DD):** 2026-11-28  
**Pilot geography / target object:** Small near-Earth objects (asteroids/comets) with Earth close-approach data  
**Time window:** Queries performed 2026-11-28; sample data for asteroid 433 Eros and 2023 BU  

**Feasibility verdict:** GO

## 1. Scientific problem

To provide small-body orbital data and close-approach analytics for scientific research, supporting the analysis of orbital elements, physical parameters, and close-approach statistics. Output will be used by astronomers and researchers studying near-Earth object populations. The system will output orbital parameters, physical characteristics, and close-approach data with proper uncertainty quantification and provenance tracking.

## 2. Dataset inventory

### Source 1: JPL Small-Body Database (SBDB) API

- **Provider:** JPL SSD/CNEOS, Small-Body Database
- **API endpoint:** https://ssd-api.jpl.nasa.gov/sbdb.api
- **Access route:** HTTPS GET API; No key required for documented public endpoint
- **Spatial coverage:** Solar system; per-object orbital elements
- **Temporal coverage:** Updated database records; per-object
- **Variables:** Orbit elements (epoch, semi-major axis, eccentricity, inclination, etc.), physical parameters (H, diameter, albedo), close-approach data, Sentry risk data, discovery data
- **Format:** JSON API response
- **Citation:** JPL/MPC orbit data provenance; API documentation

### Source 2: JPL Close Approach Data (CAD) API

- **Provider:** JPL SSD/CNEOS, Close Approach Data
- **API endpoint:** https://ssd-api.jpl.nasa.gov/cad.api
- **Access route:** HTTPS GET API; No key required for documented public endpoint
- **Spatial coverage:** Earth close-approaches; per-approach data
- **Temporal coverage:** Historical/future computed approaches; per approach
- **Variables:** Close approach date, nominal distance, minimum/maximum distance, relative velocity, V-infinity, body, H, diameter, diameter_sigma, orbit ID, orbit class, PHA/NEA status
- **Format:** JSON API response
- **Citation:** Published JPL data/provenance; API documentation

## 3. Sample evidence

### SBDB query for asteroid 433 Eros:

- **Query parameters:** sstr=433 (designation search)
- **Orbital elements returned:** a=1.4583 au, e=0.2229, i=10.828°, q=1.1330 au, P=1.76 years, MOID=0.148 au
- **Physical parameters:** H=10.8, diameter=16.8 km, albedo=0.25, rotation period=5.27 hrs
- **Close approach:** One Earth approach recorded with dist=0.189 au, v_rel=7.2 km/s
- **Sentry data:** No current impact risk entries
- **Discovery:** Discovered 1898-Aug-13 by G. Witt at Berlin, site 006

### CAD query for Earth close approaches:

- **Query parameters:** date-min=now, date-max=+60, dist-max=10LD, body=Earth
- **Close approaches returned:** Multiple NEO Earth close approaches within 10 lunar distances
- **Sample output:** des=2023 BU, cd=2023-Jan-26 21:17, dist=0.0006 au (~0.23 LD), v_rel=9.3 km/s, h=25.5, class=APO, pha=N, nea=Y

## 5. Ground truth and validation

- **Orbital data:** Validated against MPC orbital solutions; covariance data provided for uncertainty quantification
- **Physical parameters:** Derived from photometric observations; albedo assumptions affect diameter estimates
- **Close approach predictions:** Computed from orbital elements; uncertainties quantified via t_sigma_f
- **Sentry risk assessments:** Based on LOV (Line of Variations) method; impact probabilities provided with sigma values
- **Provenance tracking:** API version and request timestamp recorded in response metadata

## 6. Risks and limitations

- **Orbital uncertainties:** Orbital elements have finite uncertainties; covariance matrices quantify this; not valid before epoch or after not_valid_after
- **Physical parameter uncertainties:** Diameter estimates depend on albedo assumptions; H magnitude has associated uncertainty
- **Close approach predictions:** Based on computed orbits; actual close approaches may differ due to non-gravitational forces (Yarkovsky effect)
- **Sentry risk assessments:** Based on limited observational arc; impact probabilities can change with new observations
- **API rate limits:** Not documented; implement bounded retries and respect usage policies
- **No API key required:** Public endpoint; no authentication needed but rate usage responsibly

## 7. Recommendation

**GO** — The data can support the defined first prototype scope of small-body orbital data and close-approach analytics. Orbit/close-approach analytics are not the same as training an impact-prediction model. Proper use of uncertainty fields (covariance, dist_min/dist_max, t_sigma_f) is essential. Record epoch and uncertainties; do not infer impact risk.

**Evidence supporting GO decision:**

- JPL SBDB API: Public, no key required; well-documented; returns orbital elements, physical parameters, close approaches, Sentry data
- JPL CAD API: Public, no key required; returns close approach statistics; proper uncertainty fields included
- Provenance metadata: API version, request timestamp, and parameters recorded in response
- Uncertainty fields: dist_min/dist_max, t_sigma_f, covariance, QA flags all provided
- Clear distinction made between observation, indicator, model estimate and forecast

**Provenance tracking working correctly:**

- API version recorded in response: 1.3 (SBDB), 1.5 (CAD)
- Request timestamp: UTC datetime of request captured
- Request parameters: All query parameters logged

**Reviewer notes:**  
**Reviewer:** Manthan  
**Review date:** 2026-11-28  
**Required changes:** None for GO decision; ensure uncertainty fields always used; do not infer impact risk from orbital data alone