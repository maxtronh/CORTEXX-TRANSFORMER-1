# AI_MODELS_AND_ALGORITHMS.md — Wildfire Intelligence

## Baseline Models

- **None currently**: This project focuses on observation and documentation of active-fire detections, not model training or predictive modeling.
- **Rationale**: The principal value of this project lies in creating a documented, reproducible system for fire observation analysis that clearly separates observations from any predictive models or forecasts. The CONDITIONAL/GO verdict is based on the data's suitability for observation analysis, not model training.

## Candidate ML Models (Planned)

If future development includes ML model training, the following algorithms are candidate approaches:

| Algorithm | Purpose | Justification |
|-----------|---------|---------------|
| DBSCAN | Spatial clustering of fire points | Identify fire pattern clusters; appropriate for spatial data with varying density |
| Linear Regression | FRP prediction | Simple baseline for relating fire characteristics to radiative power |
| Random Forest | Feature importance for fire causes | Handles mixed data types; provides feature importance metrics |
| Time Series ARIMA | Fire count forecasting | For temporal fire frequency analysis (requires sufficient data history) |

## Deep Learning Architecture (Not Currently Justified)

- **Not recommended for initial implementation**: Deep learning models require substantial data, computational resources, and careful validation. Given the observation-only nature of the data and the critical limitation that active-fire detections are not fire-spread forecasts, deep learning is not recommended for the initial implementation.
- **If later justified**: Convolutional neural networks (CNNs) could be explored for spatial fire pattern classification; recurrent neural networks (RNNs/LSTMs) could be explored for temporal fire frequency analysis.

## Feature Engineering (Planned)

If ML models are later implemented, the following features could be engineered:

| Feature | Description | Type |
|---------|-------------|------|
| confidence_x_frp | Product of confidence score and FRP value | float |
| day_of_year | Day of year from acquisition date | int |
| month | Month of acquisition | categorical |
| sensor_type | MODIS or VIIRS | categorical |
| distance_to_reference | Distance to nearest reference fire perimeter | float |
| fire_duration_estimate | Estimated fire duration based on FRP persistence | float (planned) |

## Training Strategy (Planned)

If ML models are implemented:

- **Train/validation/test split**: Temporal split (chronological data division) to avoid data leakage
- **Cross-validation**: K-fold cross-validation with k=5 for robust performance estimation
- **Hyperparameter tuning**: Grid search or random search with 3-fold cross-validation
- **Model selection**: Based on balanced accuracy, F1 score, or RMSE depending on the specific task

## Inference Strategy (Planned)

If ML models are implemented:

- **Batch inference**: Process all test data at once for efficiency
- **Real-time inference**: Not currently planned (retrospective analysis only)
- **Uncertainty estimation**: Provide confidence intervals for predictions via bootstrapping or Bayesian methods

## Hyperparameter Approach (Planned)

If ML models are implemented:

- **Learning rate**: 0.001 (Adam optimizer initial learning rate)
- **Number of estimators** (for Random Forest): 100
- **Maximum tree depth**: None (expand until leaves are pure or min_samples_split reached)
- **Minimum samples per leaf**: 1 or 2 depending on overfitting observations
- **K for K-means / DBSCAN**: Determined by elbow method or maximum cluster size

## Model Selection Rationale (Planned)

If ML models are implemented:

- **Selection criterion**: Balanced combination of predictive performance, interpretability, and computational efficiency
- **No deep learning initially**: Preferred due to data limitations, interpretability needs, and the critical disclaimer that observations ≠ forecasts
- **Progressive complexity**: Start with simplest algorithm (linear regression/DBSCAN), evaluate, then incrementally add complexity
- **Validation-first**: Always validate against independent reference data before drawing conclusions

## Data Preparation (Planned)

If ML models are implemented:

- **Missing value handling**: Remove or impute missing features (median imputation for numerical, mode for categorical)
- **Feature scaling**: StandardScaler for algorithms sensitive to feature scales (SVM, k-NN, neural networks)
- **Categorical encoding**: One-hot encoding for categorical features
- **Train/test split**: 80/20 temporal split (80% training, 20% testing)
- **Cross-validation**: 5-fold cross-validation for robust performance estimation