# Algorithms — Wildfire Intelligence

## Current implementation

No AI or predictive model is implemented or claimed.

### Descriptive summaries

The analysis layer counts observations by source, satellite, confidence category, and
UTC acquisition date. It calculates arithmetic summaries for FRP only when the selected
product reports FRP. These describe the retrieved records; they are not model estimates
or validation metrics.

### Spatial grouping

DBSCAN is used to group nearby observation coordinates with haversine distance. The
default grouping radius is 5 km and the default `min_samples` is 3; the API accepts a
bounded radius and minimum sample count. Each cluster is labeled an **observation
cluster**. This algorithm does not establish a shared incident, perimeter, burn scar,
or causal relationship.

## Not in scope

No fire-spread forecast, risk model, fire-duration estimate, FRP prediction, or causal
classification is implemented. Suggested models in earlier drafts were proposals only,
not verified project capabilities, and should not be used to imply that observations
support those predictions.

## Requirements before future model work

1. Define a specific scientific question and target label that is distinct from FIRMS
   detections.
2. Obtain independently sourced reference data and verify spatial/temporal alignment.
3. Design leakage-resistant evaluation, including chronological splits for time-based
   targets where applicable.
4. Report uncertainty, coverage gaps, product limitations, and baselines.
5. Keep all future model estimates clearly separated from source observations.
