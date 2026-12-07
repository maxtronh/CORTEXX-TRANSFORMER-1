# CORTEXX TRANSFORMERS — Master Platform Architecture

This diagram defines the proposed shared platform. It is an architecture target, not a claim that every component is already implemented. Project modules should implement only the services they need.

```mermaid
flowchart TB
    USER[Researchers / Analysts / Operators] --> UI[Next.js Dashboard and Project Workspaces]
    UI --> API[FastAPI Gateway]
    API --> AUTH[Authentication and Authorization]
    API --> REG[Dataset and Model Registry]
    API --> ROUTER[Project Service Router]
    subgraph INGEST[Data Acquisition Layer]
      NASA[NASA APIs and Data Archives]
      EXT[External Scientific Sources]
      CONNECT[Reusable Connectors and Download Jobs]
      NASA --> CONNECT
      EXT --> CONNECT
    end
    CONNECT --> QA[Metadata, Schema and Quality Validation]
    QA --> STORE[(Object / Raster / Tabular Storage)]
    QA --> META[(PostgreSQL + PostGIS Metadata)]
    ROUTER --> PRE[Project-specific Preprocessing]
    STORE --> PRE
    PRE --> FE[Feature / Geospatial Processing]
    FE --> MODEL[Project-specific Model or Scientific Analytics]
    MODEL --> EVAL[Evaluation, Uncertainty and Provenance]
    EVAL --> RESULTS[(Versioned Results Store)]
    RESULTS --> API
    REG --> ROUTER
    OBS[Logs, Metrics and Experiment Tracking] --- CONNECT
    OBS --- PRE
    OBS --- MODEL
    OBS --- EVAL
```

## Shared principles
- Keep each of the 20 project modules independently testable.
- Reuse ingestion, metadata, storage, geospatial utilities and evaluation patterns where practical.
- Preserve dataset provenance, product version, retrieval timestamp, units and quality flags.
- Never mix NASA and external data without recording source attribution.
- Separate raw data, processed data, model artifacts and derived results.
- Put authentication, secrets management, access controls and audit logs around operational services.
- Do not expose unvalidated model output as an authoritative warning or scientific conclusion.
