# MASTER MERMAID DIAGRAMS

This master document indexes four Mermaid diagrams for each of the 20 CORTEXX TRANSFORMERS projects. Each project has the following four diagrams documenting the system architecture, data flow, AI workflow, and component interaction.

## Project 01 — Wildfire Intelligence

### 1. System Architecture Diagram
```mermaid
flowchart TD
    user[User] -->|Parameters| Acq[Acquisition Component]
    Acq -->|API Request| FIRMS[NASA FIRMS API]
    FIRMS -->|Raw Records| Acq
    Acq -->|Records| Valid[Validation Component]
    Valid -->|Filtered Records| Anal[Analysis Component]
    Anal -->|Results| Out[Output Component]
    Out -->|Mapped Results| user
    style user fill:#e1f5fe,stroke:#0b5391,stroke-width:2px
    style Acq fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style FIRMS fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style Valid fill:#fff3e0,stroke:#ef6c00,stroke-width:2px
    style Anal fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style Out fill:#f3e5f5,stroke:#7b1fa2,stroke-width:2px
```

### 2. End-to-End Data Flow Diagram
```mermaid
flowchart LR
    UI[User Interface] -->|Query Parameters| FIRMS_API[NASA FIRMS API]
    FIRMS_API -->|HTTP Response| Data_Ingest[Data Ingestion]
    Data_Ingest -->|Raw Records| Data_Validate[Data Validation]
    Data_Validate-->|Clean Records| Data_Preprocess[Data Preprocessing]
    Data_Preprocess -->|Analyzed Data| Analysis[Analysis Engine]
    Analysis -->|Results| Output_Engine[Output Engine]
    Output_Engine -->|Exported Files| Local_Files[Local File System]
    Data_Validate-->|Quality Metrics| Quality_Metrics[Quality Metrics]
    Analysis-->|Statistics| Statistics[Statistics Engine]
    classDef process fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    classDef infrastructure fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    classDef output fill:#f3e5f5,stroke:#7b1fa2,stroke-width:2px
    class FIRMS_API,Data_Ingest,Data_Validate,Data_Preprocess,Analysis,Output_Engine,Statistics,Quality_Metrics process
    class UI user
```

### 3. AI Training and Inference Workflow
```mermaid
flowchart TD
    data[Validated Fire Records] -->|Load Data| data_load[Data Loading]
    data_load -->|Calculate Stats| stats[Statistical Calculations]
    stats -->|Fire Count| fire_count[Fire Count Metric]
    stats -->|Mean FRP| frp_metric[Mean FRP Metric]
    stats -->|Confidence Dist| conf_dist[Confidence Distribution Metric]
    stats -->|Temporal Stats| temp_stats[Temporal Statistics Metric]
    fire_count -->|Output| results[Output Results]
    frp_metric -->|Output| results
    conf_dist -->|Output| results
    temp_stats -->|Output| results
    results -->|Export| output_files[Output Files]
    note[Note: Descriptive statistics only. No ML training or inference.]:::note
    classDef process fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    classDef metric fill:#ffeb3b,stroke:#f57f17,stroke-width:2px
    classDef output fill:#f3e5f5,stroke:#7b1fa2,stroke-width:2px
    classDef note fill:#e0e0e0,stroke:#757575,stroke-dasharray: 5 5,stroke-width:2px
    class stats process
    class fire_count,frp_metric,conf_dist,temp_stats metric
    class results,output_files output
    class note note
```

### 4. Deployment Component Interaction Diagram
```mermaid
flowchart TD
    user[User / CLI] -->|Parameters| project[Project Scripts]
    project -->|API Calls| firms[NASA FIRMS]
    firms -->|Fire Records| project
    project -->|Analysis| analysis[Analysis Module]
    analysis -->|Results| project
    project -->|Output| output[Output Module]
    output -->|Files| filesystem[File System]
    classDef component fill:#bbdefb,stroke:#1565c0,stroke-width:2px
    classDef system fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    class project,analysis,output,firms component
    class system --> project
```