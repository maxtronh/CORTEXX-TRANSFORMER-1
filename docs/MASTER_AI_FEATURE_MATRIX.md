# MASTER AI FEATURE MATRIX

# Project 01 - Wildfire
## A. FEATURES WE BUILD
- Fire observation mapping
- FRP statistics
- Confidence-based filtering
- Temporal analysis
- Spatial distribution
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: geopandas, rasterio, xarray
- Data processing: pandas, matplotlib
- API access: requests for NASA FIRMS
- Visualization: matplotlib, seaborn

# Project 02 - Agricultural
## A. FEATURES WE BUILD
- Vegetation index analysis
- Soil moisture monitoring
- Weather variable tracking
- Cross-variable correlation
- Condition reporting
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: xarray, geopandas
- Data processing: pandas, matplotlib, seaborn
- API access: requests (POWER API), custom SMAP/MODIS access
- Visualization: matplotlib, seaborn for time-series and comparison charts

# Project 03 - Flood
## A. FEATURES WE BUILD
- Flood extent mapping
- Flood duration analysis
- Precipitation correlation
- Independent reference comparison
- Confidence-based filtering
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: geopandas, rasterio, xarray
- Data processing: pandas, matplotlib
- API access: Custom MODIS/Landsat/GPM access
- Visualization: matplotlib, mapping libraries for flood extent maps

# Project 04 - Coastal
## A. FEATURES WE BUILD
- Shoreline position mapping
- Shoreline change rate analysis
- Temporal shoreline series
- Independent survey comparison
- Confidence-based filtering
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: geopandas
- Data processing: pandas, matplotlib
- API access: Custom Landsat/MODIS/tide data access
- Visualization: matplotlib, mapping libraries for shoreline position maps

# Project 05 - Urban Heat
## A. FEATURES WE BUILD
- Land-surface temperature analysis
- Urban heat island identification
- Thermal anomaly detection
- Vegetation index correlation
- Urban heat island mapping
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: geopandas, rasterio
- Data processing: pandas, matplotlib
- API access: Custom Landsat/MODIS thermal data access
- Visualization: matplotlib, mapping libraries for temperature maps

# Project 06 - Air Quality
## A. FEATURES WE BUILD
- Column NO2 documentation
- AOD documentation
- Ground reference identification
- Satellite indicator documentation
- QA flag analysis
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: geopandas
- Data processing: pandas, matplotlib
- API access: Custom OMI/MODIS access via GES DISC
- Visualization: matplotlib, mapping columns NO2 and AOD distributions

# Project 07 - NEO
## A. FEATURES WE BUILD
- SBDB orbital data retrieval
- CAD close-approach data retrieval
- Orbital element documentation
- Physical parameter documentation
- Provenance metadata tracking
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently (no impact-prediction model)
- Httpx client: 30s timeout, 3 bounded retries
- Pydantic v2 models: SBDBRequest/Response, CADRequest/Response
- Exception hierarchy: NEOAPIError, NEOAPIHTTPError, NEOAPIParseError, NEOAPITimeoutError, NEOAPIRateLimitError
- Provenance metadata: API version, request timestamp, request params

# Project 08 - Water
## A. FEATURES WE BUILD
- Reservoir monitoring
- Surface-water change
- Rainfall and soil moisture
- Hydrological indicator monitoring
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: geopandas, rasterio
- Data processing: pandas, matplotlib
- API access: Custom Landsat/SMAP/GPM access
- Visualization: matplotlib, mapping libraries for water resources

# Project 09 - Landslide
## A. FEATURES WE BUILD
- Terrain analysis
- Slope stability
- Rainfall correlation
- Vegetation correlation
- Historical inventory correlation
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: geopandas, rasterio
- Data processing: pandas, matplotlib
- API access: Custom NASADEM/Landsat/GPM access
- Visualization: mapping libraries for terrain and slope

# Project 10 - Space Life Science
## A. FEATURES WE BUILD
- OSDR/GeneLab data documentation
- NASA PSI data documentation
- Data harmonization documentation
- Cross-study analysis documentation
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: geopandas
- Data processing: pandas, matplotlib
- API access: Custom NASA OSDR/GeneLab access
- Visualization: mapping libraries for life science data

# Project 11 - Methane
## A. FEATURES WE BUILD
- Methane plume documentation
- EMIT product documentation
- Atmospheric indicator documentation
- Independent reference identification
- Plume characteristic documentation
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- API access: Custom EMIT/JPL access
- Data processing: pandas, matplotlib
- Visualization: Maps of methane plume distributions

# Project 12 - Marine Ecosystem
## A. FEATURES WE BUILD
- Ocean colour documentation
- Chlorophyll documentation
- Ocean temperature documentation
- Ecosystem indicator documentation
- Quality flag analysis
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: geopandas
- Data processing: pandas, matplotlib
- API access: Custom OceanColor/MODIS access
- Visualization: Maps of ocean colour distributions

# Project 13 - Snow and Glacier
## A. FEATURES WE BUILD
- Snow cover documentation
- Glacier change documentation
- Ice sheet monitoring
- Snow water equivalent documentation
- Quality flag analysis
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: geopandas, rasterio
- Data processing: pandas, matplotlib
- API access: Custom MODIS/Landsat/ICESat-2 access
- Visualization: mapping libraries for snow and glacier

# Project 14 - Coral Reef
## A. FEATURES WE BUILD
- Sea-surface temperature documentation
- Marine heat stress documentation
- Chlorophyll documentation
- Reef reference data documentation
- Coral bleaching index documentation
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: geopandas
- Data processing: pandas, matplotlib
- API access: Custom OceanColor/SEA-SST access
- Visualization: mapping libraries for coral reef

# Project 15 - Dust
## A. FEATURES WE BUILD
- AOD documentation
- Dust event documentation
- Atmospheric indicator documentation
- Independent ground reference identification
- Seasonal dust pattern documentation
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: geopandas
- Data processing: pandas, matplotlib
- API access: Custom MODIS aerosol access
- Visualization: Maps of aerosol optical depth and dust event distributions

# Project 16 - Ocean
## A. FEATURES WE BUILD
- SST documentation
- Ocean parameter documentation
- Ocean colour documentation
- Time-series analysis documentation
- Independent reference identification
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- API access: Custom PO.DAAC access
- Data processing: pandas, matplotlib
- Visualization: Maps of ocean parameters

# Project 17 - Solar
## A. FEATURES WE BUILD
- Solar resource documentation
- Meteorological variable documentation
- Solar resource assessment documentation
- Independent reference identification
- Variable correlation documentation
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- API access: Custom NASA POWER access
- Data processing: pandas, matplotlib
- Visualization: Solar resource time-series and river charts

# Project 18 - Land Subsidence
## A. FEATURES WE BUILD
- Ground deformation documentation
- NISAR/SAR documentation
- InSAR coherence documentation
- Elevation change documentation
- Independent reference identification
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: geopandas
- Data processing: pandas, matplotlib
- API access: Custom NISAR/SAR access
- Visualization: mapping libraries for ground deformation

# Project 19 - Forest Carbon
## A. FEATURES WE BUILD
- GEDI forest structure documentation
- Landsat biomass documentation
- MODIS vegetation documentation
- Independent reference identification
- Biomass estimation documentation
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: geopandas, rasterio
- Data processing: pandas, matplotlib
- API access: Custom GEDI/Landsat/MODIS access
- Visualization: mapping libraries for forest structure

# Project 20 - Urban Growth
## A. FEATURES WE BUILD
- Built-up area documentation
- Land-cover change documentation
- VIIRS nightlights documentation
- Independent reference identification
- Land-use change documentation
## B. TECHNOLOGIES WE USE
- Programming language: Python 3.11
- ML frameworks: None currently
- Geospatial libraries: geopandas
- Data processing: pandas, matplotlib
- API access: Custom Landsat/VIIRS access
- Visualization: mapping libraries for built-up area

