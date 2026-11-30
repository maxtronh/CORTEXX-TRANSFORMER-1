# Data and Derived Indicators — Wildfire Intelligence

## Current status

This project does not currently implement an AI or machine-learning model. The current
features are input fields and descriptive outputs for inspecting FIRMS observations;
they are not predictive features or model outputs.

## Source observation fields

Fields depend on the selected MODIS/VIIRS FIRMS product. The parser normalizes available
values such as:

| Field | Meaning |
|---|---|
| Latitude / longitude | Reported observation location |
| Acquisition time | Satellite acquisition date and time, normalized to UTC |
| Source / satellite / instrument | Product and sensor metadata |
| Confidence | Original product value plus a display category when normalizable |
| FRP (MW) | Fire Radiative Power when reported by the selected product |
| Brightness temperatures (K) | Sensor/product fields when present |
| Scan / track (km) | Pixel footprint metadata when present |

Unavailable product fields remain absent; they are not imputed.

## Current descriptive indicators

- Count of returned observations.
- Counts by source, satellite, confidence category, and UTC acquisition date.
- Mean and summed reported FRP values; these summaries include only detections with an
  FRP value and do not estimate total fire energy or area.
- DBSCAN spatial groupings using haversine distance and a configurable radius.
- Rejected-row and duplicate-row counts from parsing.

Clusters describe nearby points only. They are not confirmed fire incidents, event
boundaries, perimeters, or predictions.

## Not implemented

- Fire-cause classification or attribution.
- Fire-spread estimation, fire-risk scoring, or forecasting.
- Fire-duration estimation.
- Training, inference, model evaluation, or learned feature importance.
- Burned-area or perimeter extraction.

Any future modeling requires a separately defined target, independently sourced
reference data, an appropriate temporal/spatial validation design, and a documented
scientific justification. It must not be inferred from these dashboard indicators.
