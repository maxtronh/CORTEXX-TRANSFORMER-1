# CORTEXX TRANSFORMERS — Programme Workflow

```mermaid
flowchart TD
    A[Project Owner Receives Daily Task] --> B[Review Project Scope and Dependencies]
    B --> C[Verify Official Dataset and Product Version]
    C --> D{Data Available and Fit for Purpose?}
    D -->|No| E[Document Blocker / Conditional Scope / Alternative Data]
    E --> B
    D -->|Yes| F[Acquire Small Reproducible Sample]
    F --> G[Inspect Metadata, Units, QA Flags and Coverage]
    G --> H[Preprocess and Build Baseline]
    H --> I[Implement Project-specific AI or Analytics]
    I --> J[Independent Evaluation and Error Analysis]
    J --> K{Scientific Quality Gate Passed?}
    K -->|No| L[Revise Data, Scope or Model; Record Limitations]
    L --> H
    K -->|Yes| M[Document API, Diagram, Workflow and Demo]
    M --> N[Peer Review by Another Team Member]
    N --> O[Feature Branch, Tests and Security Checks]
    O --> P[Pull Request and Owner Approval]
    P --> Q[Merge to Main / Release]
```

## 28-week programme workflow
- Weeks 1–2: research, feasibility and dataset audits for all 20 projects.
- Weeks 3–4: shared platform, connector patterns, metadata and evaluation foundation.
- Weeks 5–8: Wave 1 — NEO, Wildfire, Agriculture, Air Quality.
- Weeks 9–12: Wave 2 — Space Life Science, Flood, Coastal, Marine Ecosystem.
- Weeks 13–16: Wave 3 — Methane, Urban Heat, Water, Glacier.
- Weeks 17–20: Wave 4 — Dust, Landslide, Solar, Coral Reef.
- Weeks 21–24: Wave 5 — Ocean, Subsidence, Urban Growth, Forest Carbon.
- Weeks 25–28: integration, independent validation, hardening and pilot selection.

The week plan is a planning baseline. Data access, label availability and validation effort may change project sequencing.
