# Dataset Audit - NEO Analytics

**Owner:** Manthan
**Date (UTC):** 2026-11-30
**Pilot geography / target object:** 433 Eros and its close approaches to Earth
**Time window:** API query from 1900-01-01 through 2100-01-01
**Feasibility verdict:** CONDITIONAL

## 1. Scientific problem

Provide a reproducible view of small-body orbital properties and JPL-computed Earth close approaches, including the reported uncertainty bounds and data provenance. The first prototype is a descriptive data client and visualization input, not an impact-probability model or an operational warning system.

The intended users are the research team exploring object and close-approach data. Outputs should identify the API source, retrieval time, query, orbit solution, units, and uncertainty. A close-approach record is a computed result from the current orbit solution; it is not itself an independently observed event or a claim that an impact will occur.

## 2. Dataset inventory

### JPL Small-Body Database (SBDB) API

- **Provider and product:** NASA/JPL Small-Body Database API.
- **Version observed:** API 1.3.
- **Official documentation:** https://ssd-api.jpl.nasa.gov/doc/sbdb.html
- **Sample request:** `https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=433&phys-par=1&full-prec=1`
- **Access:** Public HTTPS GET; no API key was required for this request.
- **Coverage and resolution:** Cataloged small bodies; per-object orbital and physical parameters, not a gridded spatial product.
- **Temporal characteristics:** Orbit solution and observation-arc dates are object-specific and change when the orbit is updated.
- **Variables and units:** Orbital elements include semi-major axis in au, eccentricity (dimensionless), angles in degrees, and element-specific sigma values. Physical parameters can include diameter in km and a reported sigma. Parameters vary by object and may be absent.
- **Format:** JSON; no raster CRS applies.
- **Retrieval date:** 2026-11-30 UTC.
- **Usage and citation:** Cite the JPL SBDB API documentation and retain retrieval date, request parameters, API version, and any source citations included with physical parameters.

### JPL Close Approach Data (CAD) API

- **Provider and product:** NASA/JPL Small-Body Database Close Approach Data API.
- **Version observed:** API 1.5.
- **Official documentation:** https://ssd-api.jpl.nasa.gov/doc/cad.html
- **Sample request:** `https://ssd-api.jpl.nasa.gov/cad.api?des=433&date-min=1900-01-01&date-max=2100-01-01&dist-max=0.2&body=Earth&limit=3`
- **Access:** Public HTTPS GET; no API key was required for this request.
- **Coverage and resolution:** Per-object close approaches to a selected body; not a gridded spatial product. The example query spans 1900-2100.
- **Temporal characteristics:** Event epochs are reported in TDB. The API returns historical and computed future approaches within the requested interval.
- **Variables and units:** Nominal approach distance and 3-sigma minimum/maximum distance in au; relative and v-infinity velocity in km/s; absolute magnitude H; 3-sigma time uncertainty as a formatted duration. The sample has no raster CRS.
- **Format:** JSON.
- **Retrieval date:** 2026-11-30 UTC.
- **Usage and citation:** Cite the JPL CAD API documentation and retain retrieval date, exact query, API version, and orbit ID.

## 3. Sample evidence

### SBDB sample

The request for `sstr=433` returned **433 Eros** (SPK ID `20000433`), classified as an Amor-class NEO and not a PHA in this response. The orbit solution was dated 2021-05-24; the response reported observations from 1893-10-29 through 2021-05-13, 9,130 observations, and a 46,582-day data arc. The returned physical-parameter record gave diameter **16.84 km** with sigma **0.06 km**. The orbit elements also included uncertainty values, for example eccentricity sigma `9.3902E-9`.

### CAD sample

The documented Eros query above returned **3 records** with **5 total matches**. The first record was:

| Field | Value |
|---|---:|
| Designation / orbit ID | 433 / 659 |
| Close-approach epoch | 1931-Jan-30 04:07 TDB |
| Nominal distance | 0.1740731458 au |
| 3-sigma distance bounds | 0.1740730212-0.1740732704 au |
| Relative velocity | 5.9208185 km/s |
| V-infinity | 5.9182327 km/s |
| 3-sigma time uncertainty | less than 1 minute |
| Absolute magnitude H | 10.40 |

These are API response values observed on the retrieval date, not a frozen long-term snapshot. JPL may update the orbit solution and consequently revise computed close approaches.

## 4. Ground truth and validation

- **Initial target:** No supervised target label is defined. The prototype reports API values and their provenance rather than estimating a new scientific quantity.
- **Reference data:** For a later orbit-prediction study, compare frozen predictions with later independent observations or an independently generated orbit solution. Do not treat the current CAD response as independent ground truth for a model trained or tuned on the same orbital data.
- **Alignment:** Any future comparison must align object designation, event epoch, target body, and orbit-solution issue date.
- **Leakage and bias:** Current API responses can incorporate observations made after a historical close approach. Randomly splitting current rows would leak future information. Catalog coverage and observation history are nonuniform.

## 5. Proposed baseline

- **Baseline:** Reproduce the API query and report close approaches sorted by date or nominal distance, alongside the 3-sigma distance and time bounds.
- **Inputs:** Object designation, target body, requested date interval, distance limit, and the returned orbit ID/API version.
- **Output:** A descriptive table or plot of computed approach epochs, distances, velocities, and uncertainty bounds.
- **Evaluation:** Check field parsing, units, query reproducibility, and a small set of values against the raw API response. No predictive accuracy metric is justified for this descriptive baseline.
- **Split strategy:** Not applicable until a prediction target and frozen, time-versioned input snapshots exist. A later model must use chronological snapshots and future observations for evaluation.

## 6. Risks and limitations

- Orbit solutions and close-approach records can change as new observations are incorporated; retain exact request parameters, retrieval timestamp, API version, and orbit ID.
- A 3-sigma interval is not a complete probability distribution and should not be presented as an impact probability.
- Physical parameters have uneven availability and may rely on different source observations; preserve their citations and uncertainties.
- A current retrospective query may include information unavailable at the historical prediction date.
- Access was verified for the documented public endpoints; terms and API behavior should be rechecked before a public or operational deployment.
- The prototype requires only small JSON responses and ordinary CPU/storage; no satellite archive or specialized geospatial stack is needed.

## 7. Recommendation

**CONDITIONAL GO** for a reproducible descriptive API prototype using SBDB and CAD. The public endpoints are accessible without credentials and return object properties, close-approach records, units, solution identifiers, and uncertainty fields. **NO-GO** for an impact-prediction or impact-risk claim at this stage: no independent target labels, frozen historical API snapshots, or validation design have been established.

## 8. Reviewer notes

**Reviewer:**  
**Review date:**  
**Required changes:**
