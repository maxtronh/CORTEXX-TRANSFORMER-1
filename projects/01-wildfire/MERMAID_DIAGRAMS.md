# MERMAID_DIAGRAMS.md — Wildfire Intelligence

## 1. System Architecture Diagram

```mermaid
flowchart TD
    %% User Interface
    user[User] -->|Parameters (bbox, date range, sensor)| Acq[Acquisition Component]
    
    %% Acquisition
    Acq -->|API Request| FIRMS[NASA FIRMS API]
    FIRMS -->|Raw Fire Records| Acq
    
    %% Validation
    Acq -->|Raw Records| Valid[Validation Component]
    Valid -->|Filtered Records| Anal[Analysis Component]
    
    %% Analysis
    Anal -->|Spatial/Patial Stats| Anal[Analysis Component]
    Anal -->|Output Results| Out[Output Component]
    
    %% Output
    Out -->|Mapped Results| user
    Out -->|Reports/Figures| docs[Documentation]
    
    %% Metadata
    style user fill:#e1f5fe,stroke:#0b5391,stroke-width:2px
    style Acq fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style FIRMS fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    style Valid fill:#fff3e0,stroke:#ef6c00,stroke-width:2px
    style Anal fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    style Out fill:#f3e5f5,stroke:#7b1fa2,stroke-width:2px
```

## 2. End-to-End Data Flow Diagram

```mermaid
flowchart LR
    %% Input
    UI[User Interface] -->|Query Parameters| FIRMS_API[NASA FIRMS API]
    
    FIRMS_API -->|HTTP Response| Data_Ingest[Data Ingestion]
    Data_Ingest -->|Raw Records| Data_Validate[Data Validation]
    Data_Validate-->|Clean Records| Data_Preprocess[Data Preprocessing]
    Data_Preprocess -->|Analyzed Data| Analysis[Analysis Engine]
    Analysis -->|Results| Output_Engine[Output Engine]
    Output_Engine -->|Exported Files| Local_Files[Local File System]
    
    %% Quality Feedback
    Data_Validate -->|Quality Metrics| Quality_Metrics[Quality Metrics]
    Analysis -->|Statistics| Statistics[Statistics Engine]
    
    %% Styling
    classDef process fill:#e3f2fd,stroke:#1565c0,stroke-width:2px,color:#000000
    classDef infrastructure fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px,color:#000000
    classDef output fill:#f3e5f5,stroke:#7b1fa2,stroke-width:2px,color:#000000
    
    class FIRMS_API,Data_Ingest,Data_Validate,Data_Preprocess,Analysis,Output_Engine,Statistics,Quality_Metrics process
    classDef user fill:#e1f5fe,stroke:#0b5391,stroke-width:2px,color:#000000
    class UI user
```

## 3. AI Training and Inference Workflow

```mermaid
flowchart TD
    %% Since there is no ML model training, this diagram documents the descriptive statistics workflow
    
    %% Input
    data[Validated Fire Records] -->|Load Data| data_load[Data Loading]
    
    data_load -->|Calculate Stats| stats[Statistical Calculations]
    
    stats -->|Fire Count| fire_count[Fire Count Metric]
    stats -->|Mean FRP| frp_metric[Mean FRP Metric]
    stats -->|Confidence Dist| conf_dist[Confidence Distribution Metric]
    stats -->|Temporal Stats| temp_stats[Temporal Statistics Metric]
    
    %% Output
    fire_count -->|Output| results[Output Results]
    frp_metric -->|Output| results
    conf_dist -->|Output| results
    temp_stats -->|Output| results
    
    results -->|Export| output_files[Output Files]
    
    %% Note: No ML training involved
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

## 4. Deployment or Component Interaction Diagram

```mermaid
flowchart TD
    %% Components
    user[User / CLI] -->|Parameters| project[Project Scripts]
    project -->|API Calls| firms[NASA FIRMS]
    firms -->|Fire Records| project
    project -->|Analysis| analysis[Analysis Module]
    analysis -->|Results| project
    project -->|Output| output[Output Module]
    output -->|Files| filesystem[File System]
    
    %% Styling
    classDef component fill:#bbdefb,stroke:#1565c0,stroke-width:2px
    classDef system fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    
    class project,analysis,output,firms component
    class system --> project
```