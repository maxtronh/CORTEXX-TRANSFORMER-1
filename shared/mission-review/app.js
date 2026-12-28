import {Map as MLMap,NavigationControl,Marker,setWorkerUrl} from './maplibre-gl.mjs';
setWorkerUrl(new URL('./maplibre-gl-worker.mjs',import.meta.url).href);
const protectedMode=document.body.dataset.protected==='true';
const $=id=>document.getElementById(id);
const descriptions={
'01-wildfire':['Wildfire Intelligence','Where have fires been observed?','NASA FIRMS detection feed (not fetched in this review)','Filter quality, timestamp and bounded geographic area; verified DEM independently checked.','Detection markers would be observations, not fire perimeters. No authenticated FIRMS result loaded. The Western Ghats terrain is elevation context only.'],
'02-agriculture':['Agriculture Intelligence','What environmental conditions are available for the selected area?','NASA POWER, MERRA-2 gridded temperature','Parse UTC T2M, validate units and missing values; render archive observation.','Gridded temperature is regional context, not a farm sensor, crop yield or irrigation recommendation.'],
'03-flood':['Flood Intelligence','How did recorded rainfall change over the selected dates?','NASA POWER precipitation (PRECTOTCORR)','Check units mm/day and dates; display daily observations.','Rainfall alone cannot establish actual inundation, flood depth or prediction.'],
'04-coastal':['Coastal Intelligence','What can a coastal tide gauge tell us?','NOAA CO-OPS water level, station 9414290','Check station, datum, UTC time, and measurement quality.','NOAA warns January–July 2024 records from this station are inaccurate; archived January samples excluded from analytics. No coastal inundation claim.'],
'05-urban-heat':['Urban Heat Intelligence','What land-surface temperature context is available?','NASA POWER TS','Validate temperature and date; show gridded surface temperature archive.','Surface temperature is not personal heat exposure; no city-block heat island inference.'],
'06-air-quality':['Air Quality Intelligence','What is the observed aerosol optical depth?','NASA POWER AOD_55','Check dimensionless units, date, missing values; present observations.','AOD measures the atmospheric column; not surface PM2.5 or exposure.'],
'07-neo':['Near-Earth Object Analytics','Review archived astronomical observations only.','No verified observation loaded here','Passive catalog data validation only.','No validated live catalog in this review; no trajectory, targeting, or impact forecasting.'],
'08-water':['Water Resource Intelligence','How much of the browse image is classified as water?','NASA PO.DAAC OPERA DSWx-HLS browse classifications','Separate open and partial water pixels; mask clouds/unknown and validate image dates.','Browse-pixel fraction is not water depth, volume or exact reservoir area. Coverage outline is not a water boundary.'],
'09-landslide':['Terrain & Rainfall Context','What terrain and rainfall context is available?','NASA POWER rainfall plus verified Copernicus elevation tile','Validate dates, units and independently checked elevation grid.','Rainfall and terrain here are context only; no real susceptibility, probability or hazard forecast.'],
'10-space-life-science':['Space Telemetry','What is a passive equipment environment record?','No verified telemetry feed loaded','Synthetic non-biological empty-rack temperature workflow only.','No biological measurements, organism work, or live mission data.'],
'11-methane':['Methane Intelligence','What methane-column observations are available?','No verified live methane feed loaded','Synthetic column visualization requires validated observation quality flags.','No methane source attribution or facility emissions claims.'],
'12-marine-ecosystem':['Marine Ecosystem','Compare observations only when data provenance is established.','No verified marine observation loaded','Synthetic seasonal equal-area ratio demonstration.','No bloom, ecosystem-health or causal interpretation.'],
'13-glacier':['Snow & Glacier','What snow-depth archive is available at the selected grid location?','NASA POWER SNODP with NSIDC provenance','Validate snow-depth units, dates and provenance; display archive values.','Gridded snow depth is not glacier mass, density or continuous glacier-wide change.'],
'14-coral-reef':['Coral Reef Context','What environmental thermal context is available?','No verified coral observation loaded','Synthetic thermal context and missing-data masks.','No real bleaching assessment or ecosystem-health claim.'],
'15-dust':['Dust & Aerosol','What aerosol-column context is available?','NASA POWER AOD_55','Validate AOD units and observed dates; display archive.','Not surface PM, dust composition, trajectories or exposure.'],
'16-ocean':['Ocean Environmental Intelligence','What monthly sea-level departures are available?','NOAA CO-OPS monthly MSL departure','Validate datum and month; show 2023 monthly archive only.','Station-specific archived departures do not establish a sea-level trend or coastal flood prediction.'],
'17-solar':['Solar Energy Context','What daily solar irradiance has been archived?','NASA POWER ALLSKY_SFC_SW_DWN','Validate kWh/m²/day, date and missing versus measured zero.','Horizontal irradiance does not establish site yield or PV output.'],
'18-subsidence':['Ground Change Context','What ground-motion observations are available?','No verified source loaded','Synthetic line-of-sight comparison only.','No vertical motion, actual ground hazard or forecast.'],
'19-forest-carbon':['Forest Carbon Context','What forest biomass observations are available?','No verified source loaded','Synthetic sampled biomass and uncertainty/QA masks.','No forest-wide carbon stock, credits or claims.'],
'20-urban-growth':['Urban Growth Intelligence','How does classified built-up fraction differ between archive years?','ESA WorldCover 2020 and 2021 overview statistics','Validate individual version/observation year, class 50 and valid pixel totals.','Overview fraction is not a building footprint, population estimate or urban growth forecast.']
};
const pointMap={'01-wildfire':[73.6825,18.245],'02-agriculture':[79.0882,21.1458],'03-flood':[79.0882,21.1458],'04-coastal':[-122.4667,37.8067],'05-urban-heat':[79.0882,21.1458],'06-air-quality':[79.0882,21.1458],'09-landslide':[73.6825,18.245],'13-glacier':[79.08,30.91],'15-dust':[70.9083,26.9157],'16-ocean':[-122.4667,37.8067],'17-solar':[71.915,27.539]};
const bounds={'08-water':[79.019,20.744,80.086,21.745],'20-urban-growth':[78,21,81,24]};
const liveCards=new Map(), providerMessages=new Map();let refreshEpoch=0, activeAbort=null;
let data, selected='02-agriculture', map, marker, mapReady=false, terrainHandle, activeTerrain=false, userWants3D=true, terrainDesired=true, terrainFailed=false;
function txt(el,value){el.textContent=value??'—'}
function node(tag,cls,value){const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n}
function getMode(slug){return slug==='04-coastal'?'excluded':slug==='01-wildfire'?'terrain':data.items[slug]?'archive':'unknown'}
function nav(){const query=$('search').value.toLowerCase();$('nav').replaceChildren();for(const c of data.catalog){let desc=descriptions[c.slug];if(!desc)continue;if(!(c.name+' '+desc[0]+' '+c.slug).toLowerCase().includes(query))continue;const b=node('button',c.slug===selected?'active':'');b.type='button';b.dataset.slug=c.slug;if(c.slug===selected)b.setAttribute('aria-current','page');b.append(node('span','num',String(c.project_id).padStart(2,'0')),node('span','',desc[0]),node('i','dot '+(getMode(c.slug)==='archive'?'arch':getMode(c.slug)==='excluded'?'warn':'')));b.addEventListener('click',()=>select(c.slug));$('nav').append(b)}}
function setSteps(parts){$('pipeline').replaceChildren();parts.forEach((p,i)=>{let e=node('div','step');let body=node('div');body.append(node('strong','',p[0]),node('p','',p[1]));e.append(node('b','',String(i+1).padStart(2,'0')),body);$('pipeline').append(e)})}
function syncButtons(){
 const g2=!activeTerrain&&!terrainDesired, g3=!activeTerrain&&terrainDesired, gt=activeTerrain;
 $('geoBtn').classList.toggle('on',g2);$('geoBtn').setAttribute('aria-pressed',String(g2));
 $('geo3dBtn').classList.toggle('on',g3);$('geo3dBtn').setAttribute('aria-pressed',String(g3));
 $('terrainBtn').classList.toggle('on',gt);$('terrainBtn').setAttribute('aria-pressed',String(gt));
}
function set3D(enabled){
 terrainDesired=!!enabled&&!terrainFailed;
 syncButtons();
 if(!mapReady||!map||activeTerrain)return;
 if(terrainDesired){
  if(!map.getSource('terrain-dem')) map.addSource('terrain-dem',{type:'raster-dem',url:'https://tiles.mapterhorn.com/tilejson.json',tileSize:512,encoding:'terrarium',attribution:'<a href="https://mapterhorn.com/attribution/">Elevation · Mapterhorn source attribution</a>'});
  map.setTerrain({source:'terrain-dem',exaggeration:1}); map.setPitch(55); map.setBearing(-16);
  $('mapNotice').hidden=false;txt($('mapNotice'),'3D elevation loading · Mapterhorn DEM');
  txt($('mapSource'),'OpenFreeMap / OSM · Elevation: Mapterhorn');
 }else{
  if(map.getTerrain())map.setTerrain(null);map.setPitch(0);map.setBearing(0);
  if(terrainFailed){$('mapNotice').hidden=false;txt($('mapNotice'),'Elevation tiles unavailable · showing 2D geography');}
  else $('mapNotice').hidden=true;
  txt($('mapSource'),'OpenFreeMap · © OpenMapTiles · © OpenStreetMap');
 }
}
function fitMap(){if(!mapReady||!map)return;const slug=selected;const b=bounds[slug],p=pointMap[slug];
 if(marker){marker.remove();marker=null} if(map.getSource('coverage'))map.getSource('coverage').setData({type:'FeatureCollection',features:[]});
 if(b){const [w,s,e,n]=b;map.getSource('coverage').setData({type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[[[w,s],[e,s],[e,n],[w,n],[w,s]]]}});map.fitBounds([[w,s],[e,n]],{padding:48,duration:0,pitch:0,bearing:0});}
 else if(p){marker=new Marker({color:'#5be6d0'}).setLngLat(p).addTo(map);map.jumpTo({center:p,zoom:slug==='01-wildfire'||slug==='09-landslide'?11:8,pitch:0,bearing:0});}
 else map.jumpTo({center:[78,22],zoom:3.4,pitch:0,bearing:0});
 set3D(terrainDesired);
}
function useMap(enable3D=userWants3D){terrainDesired=!!enable3D&&!terrainFailed;activeTerrain=false;if(terrainHandle){terrainHandle.dispose?.();terrainHandle=null} $('terrainView').hidden=true;$('map').hidden=false;syncButtons();txt($('mapSource'),'OpenFreeMap · © OpenMapTiles · © OpenStreetMap');
 if(!map){try{
 map=new MLMap({container:'map',style:'https://tiles.openfreemap.org/styles/liberty',center:[78,22],zoom:4,attributionControl:true,maxPitch:80});
 map.addControl(new NavigationControl(),'top-right');
 map.on('load',()=>{
  map.addSource('coverage',{type:'geojson',data:{type:'FeatureCollection',features:[]}});map.addLayer({id:'coverage-fill',type:'fill',source:'coverage',paint:{'fill-color':'#147f85','fill-opacity':0.20}});map.addLayer({id:'coverage-line',type:'line',source:'coverage',paint:{'line-color':'#00cfb2','line-width':3,'line-dasharray':[2,2]}});mapReady=true;$('mapNotice').hidden=true;fitMap();
 });
 map.on('idle',()=>{if(!activeTerrain&&terrainDesired&&!terrainFailed&&map.getTerrain()){
  const z=map.queryTerrainElevation(map.getCenter(),{exaggerated:false});
  if(Number.isFinite(z)){$('mapNotice').hidden=false;txt($('mapNotice'),'3D terrain · streamed DEM · center ≈ '+Math.round(z)+' m · 1×');}
  else {$('mapNotice').hidden=false;txt($('mapNotice'),'Elevation unavailable at current view; 3D not yet verified.');}
 }});
 map.on('error',e=>{if(!activeTerrain){$('mapNotice').hidden=false;
  if(e.sourceId==='terrain-dem'){terrainFailed=true;terrainDesired=false;if(map.getTerrain())map.setTerrain(null);map.setPitch(0);map.setBearing(0);syncButtons();txt($('mapNotice'),'Elevation tiles unavailable · showing 2D geography');}
  else if(!mapReady){txt($('mapNotice'),'Public basemap unavailable · data records remain valid below.');}
  else txt($('mapNotice'),'Some basemap tiles unavailable. Data records remain available.');
 }});
 }catch(e){$('mapNotice').hidden=false;txt($('mapNotice'),'WebGL or map service unavailable. No fake map drawn.')}}else{map.resize();fitMap()}}
async function useTerrain(){if(!['01-wildfire','09-landslide'].includes(selected))return;const slug=selected,ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000);try{const res=await fetch(protectedMode?'/api/terrain-grid':'/api/terrain',{cache:'no-store',redirect:'error',signal:ctrl.signal});if(res.status===401){location.replace('/');return}if(!res.ok)throw Error('terrain unavailable');const t=await res.json();if(slug!==selected)return;activeTerrain=true;$('map').hidden=true;$('terrainView').hidden=false;$('mapNotice').hidden=true;if(terrainHandle)terrainHandle.dispose?.();terrainHandle=window.CortexGeo3D.mount($('terrainView'),{mode:'elevation',terrain:t,label:'Western Ghats · verified 6.016 km DEM',bounds:[73.6539,18.218,73.7111,18.272]});syncButtons();txt($('mapSource'),'Copernicus WorldDEM-90 · EGM2008 elevation');}catch(e){if(slug===selected){$('mapNotice').hidden=false;txt($('mapNotice'),ctrl.signal.aborted?'Verified terrain request timed out.':'Verified terrain unavailable.');}}finally{clearTimeout(timer)}}
function select(slug){if(!descriptions[slug])return;if(activeAbort){activeAbort.abort();activeAbort=null}selected=slug;const d=descriptions[slug],arch=data.items[slug],response=liveCards.get(slug),a=response||arch,m=getMode(slug);const verifiedResponse=!!response&&response.mode==='live'&&response.provenance==='observed';let allowed=a&&(m==='archive'||verifiedResponse);const rows=allowed?a.rows:[];txt($('title'),d[0]);txt($('summary'),d[1]);txt($('status'),verifiedResponse?'PROVIDER RESPONSE':response?.mode==='archive_fallback'&&m!=='excluded'?'ARCHIVE FALLBACK':m==='archive'?'ARCHIVED':m==='terrain'?'TERRAIN ONLY':m==='excluded'?'QUALITY HOLD':'UNKNOWN');txt($('statusSub'),verifiedResponse?'New provider response; see actual observation date':m==='archive'?'Validated public archive, not live':m==='excluded'?'Provider quality warning':m==='terrain'?'Elevation exists; detections unavailable':'No verified archive in this review');txt($('period'),rows.length?rows[0][0].slice(0,10)+(rows.length>1?' → '+rows.at(-1)[0].slice(0,10):''):'Not available');txt($('metric'),allowed?a.metric:'Source records not available');const retTxt=a?.retrieved_at?(/(?:Z|[+-]\d{2}:\d{2})$/.test(a.retrieved_at)?a.retrieved_at:a.retrieved_at+' UTC'):'unknown';txt($('recordNote'),allowed?a.location+' · '+a.units+' · retrieved '+retTxt+' · '+rows.length+' records':d[4]);txt($('limit'),d[4]);const refresh=$('refreshSource');refresh.hidden=!(protectedMode&&arch);refresh.disabled=false;txt($('providerStatus'),providerMessages.get(slug)||(protectedMode&&arch?'Provider refresh is explicit; the archive remains available if refresh fails.':''));const src=$('sourceLink');src.hidden=!a&&m!=='excluded';if(m==='excluded'&&!verifiedResponse){src.href='https://tidesandcurrents.noaa.gov/stationhome.html?id=9414290';txt(src,'NOAA quality advisory ↗')}else if(a){src.href=a.url;txt(src,'Provider source ↗')}else src.removeAttribute('href');
  setSteps([['SOURCE / INPUT',d[2]],['VALIDATION / TRANSFORMATION',d[3]],['PRESENTATION / RESULT',allowed?(verifiedResponse?'Existing source adapter validated the provider response; dates and original units are retained.':'Existing sources.archive() validates public archive schema; this read-only panel displays the returned dates and numeric values in original units.'):m==='terrain'?'Checksummed elevation grid provides map context only. No live detection read.':'No verified values admitted; show missing evidence explicitly.'],['SYSTEM STATE',protectedMode?'Protected session returned validated archive/catalog. Current owner database status is visible in Admin operations. Provider refresh is separate and explicit.':'Local API served the validated archive/catalog. Authentication, hosted DB and new provider fetches are not part of this preview.']]);
  $('results').replaceChildren();if(allowed){const t=node('table');const head=node('thead');const tr=node('tr');['Observed date / UTC','Value ('+a.units+')','Quality / context'].forEach(s=>tr.append(node('th','',s)));head.append(tr);t.append(head);const body=node('tbody');for(const r of rows){let row=node('tr');row.append(node('td','',String(r[0])),node('td','',r[1]===null?'Missing':String(r[1])),node('td','',r[2]??'Archived record'));body.append(row)}t.append(body);$('results').append(t)}else $('results').append(node('div','empty',m==='terrain'?'No verified FIRMS observations. Use DEM detail to inspect the independently verified elevation dataset.':m==='excluded'?'Measurements withheld from analysis because the provider advises against use.':'No archived evidence available for this module. Original fixture logic can be reviewed separately.'));
  $('terrainBtn').disabled=!['01-wildfire','09-landslide'].includes(slug);txt($('mapTitle'),bounds[slug]?'Archive tile coverage':pointMap[slug]?(m==='terrain'?'Verified terrain location':'Archive observation location'):'Geographic context only');txt($('mapDetail'),bounds[slug]?'Outline represents the product coverage, not the spatial distribution of measured values.':pointMap[slug]?(m==='terrain'?'Marker is the verified elevation grid center, not a fire detection.':m==='excluded'?'Station location only; sample results withheld.':'Marker identifies the grid query or station; not a field-scale area or hazard boundary.'):'No evidence geometry loaded. Basemap is for orientation only.');nav();const isMapped=!!(bounds[slug]||pointMap[slug]);$('geo3dBtn').disabled=!isMapped||terrainFailed;useMap(userWants3D&&isMapped);
}
async function refreshProvider(){
 if(!protectedMode||!data?.items[selected])return;
 const slug=selected, seq=++refreshEpoch;
 if(activeAbort)activeAbort.abort();
 const ctrl=activeAbort=new AbortController(), timer=setTimeout(()=>ctrl.abort(),15000);
 $('refreshSource').disabled=true;txt($('providerStatus'),'Requesting current source response…');
 try{
  const res=await fetch('/api/live/'+encodeURIComponent(slug),{cache:'no-store',redirect:'error',signal:ctrl.signal});
  if(res.status===401){location.replace('/');return}
  if(res.status===429){const retry=res.headers.get('Retry-After')||'30';if(seq===refreshEpoch&&selected===slug){providerMessages.set(slug,'Rate limit reached · retry after '+retry+'s.');txt($('providerStatus'),providerMessages.get(slug));}return}
  if(!res.ok)throw new Error('status '+res.status);
  const r=await res.json();
  if(r.mode==='quality_hold'&&r.slug===slug){
    if(seq!==refreshEpoch||selected!==slug)return;
    liveCards.delete(slug);
    providerMessages.set(slug,'NOAA quality advisory active · January–July 2024 observations remain withheld.');
    select(slug);return;
  }
  if(!['live','archive_fallback'].includes(r.mode)||r.slug!==slug||!['observed','observed_local_archive'].includes(r.provenance)||!Array.isArray(r.rows)||r.rows.length>100)throw new Error('Invalid source response');
  if(seq!==refreshEpoch||selected!==slug)return;
  liveCards.set(slug,r);
  providerMessages.set(slug,r.mode==='live'?'Provider response received · observation '+String(r.observed_at||'unknown')+' · retrieved '+String(r.retrieved_at||'unknown')+(r.cache_hit?' · cached response':''):'Provider unavailable · archived fallback, actual observations not current');
  select(slug);
 }catch(e){if(seq===refreshEpoch&&selected===slug){liveCards.delete(slug);providerMessages.set(slug,ctrl.signal.aborted?'Provider request timed out; retaining validated archive only.':'Provider request unavailable; retaining validated archive only.');select(slug);}}
 finally{clearTimeout(timer);if(activeAbort===ctrl)activeAbort=null;if(seq===refreshEpoch&&selected===slug)$('refreshSource').disabled=false}
}
$('refreshSource').addEventListener('click',refreshProvider);
$('search').addEventListener('input',()=>data&&nav());$('geoBtn').addEventListener('click',()=>{userWants3D=false;useMap(false);});$('geo3dBtn').addEventListener('click',()=>{if(!terrainFailed){userWants3D=true;useMap(true);}});$('terrainBtn').addEventListener('click',useTerrain);
const bootCtrl=new AbortController(), bootTimer=setTimeout(()=>bootCtrl.abort(),15000);
try{const response=await fetch(protectedMode?'/api/archive':'/api/mission',{cache:'no-store',redirect:'error',signal:bootCtrl.signal});if(response.status===401){location.replace('/');}if(!response.ok)throw Error('archive unavailable');data=await response.json();txt($('archives'),Object.keys(data.items).length+' / 20');select(selected)}catch(e){txt($('title'),'Archive validation failed');txt($('summary'),bootCtrl.signal.aborted?'Archive request timed out; retry by reloading.':'No values displayed; check the local review backend.');$('mapNotice').hidden=false;txt($('mapNotice'),'Data unavailable');}finally{clearTimeout(bootTimer);}
