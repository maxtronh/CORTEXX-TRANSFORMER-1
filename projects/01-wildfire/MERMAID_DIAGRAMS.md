# Architecture Diagrams — Wildfire Intelligence

## Request and data flow

```mermaid
flowchart LR
    Browser[Dashboard in browser] -->|bounded product, area, date query| API[FastAPI service]
    API -->|server-side MAP_KEY and Area API request| FIRMS[NASA FIRMS]
    FIRMS -->|CSV response| Parser[CSV normalization and validation]
    Parser -->|typed observations and quality counts| Memory[Latest query in process memory]
    Memory --> Analysis[Descriptive summaries and DBSCAN grouping]
    Analysis --> API
    API -->|GeoJSON, timeline, exports| Browser
```

## Service components

```mermaid
flowchart TD
    UI[Static HTML, CSS, JavaScript dashboard] --> Routes[FastAPI routes]
    Routes --> Contracts[Validated query and observation contracts]
    Routes --> Client[FIRMS Area API client]
    Client -->|MAP_KEY kept server-side| NASA[NASA FIRMS]
    Client --> CSV[CSV parser, retries, bounded response, short cache]
    CSV --> Models[Normalized observation records]
    Models --> Stats[Counts and FRP summaries]
    Models --> Clusters[Haversine DBSCAN observation clusters]
    Stats --> Exports[CSV and GeoJSON export]
    Clusters --> Exports
    Exports --> Routes
```

## Boundaries and current gaps

```mermaid
flowchart LR
    FIRMS[NASA FIRMS observations] --> Prototype[Local prototype]
    Prototype -->|point observations and descriptive indicators| User[Research / review user]
    Prototype -. not implemented .-> Storage[Durable database]
    Prototype -. not implemented .-> Burned[MCD64A1 burned-area ingestion]
    Prototype -. not implemented .-> Validation[Independent perimeter validation]
    Prototype -. not implemented .-> Forecast[Fire spread or risk forecast]
```

The current result is stored in memory and is lost when the service restarts. A map
point is not a perimeter or verified incident. No prediction is produced.
