// Deliberately invented fixtures. Coordinates are for orientation, not monitoring sites.
export const scene = Object.freeze({ region: "Central India fixture", center: [79.09, 21.15],
  provenance: "cortexx-synthetic-v1", synthetic: true, cellSizeDeg: 0.08 });
export const metrics = Object.freeze({
  aod: { name: "Satellite aerosol optical depth", unit: "dimensionless at 550 nm", scale: 0.8 },
  pm25: { name: "Ground PM2.5", unit: "µg/m³, hourly average", scale: 75 },
});
export const stations = [
  { id: "DEMO-A", lon: 79.07, lat: 21.16, cell: "C4" },
  { id: "DEMO-B", lon: 79.176, lat: 21.22, cell: "C8" },
  { id: "DEMO-C", lon: 79.006, lat: 21.07, cell: "C0" },
  { id: "DEMO-D", lon: 79.25, lat: 21.15, cell: null },
];
export const dates = Object.freeze(["2025-11-04", "2025-11-05", "2025-11-06"]);

export const catalog={schema:'p06-air-quality/v1',dataMode:'synthetic',scene,dates,metrics};
export const limit=32768;
export function route(req){
  if(req.method!=='GET')return {error:'method_not_allowed',status:405};
  const url=new URL(req.url),q=url.searchParams;
  if(!/^\/(?:api\/|functions\/v1\/)?p06-air-quality\/?$/.test(url.pathname)&&url.pathname!=='/')
    return {error:'unknown_route',status:404};
  if(url.search.length>100||[...q.keys()].some(k=>!['date','mode'].includes(k)||q.getAll(k).length!==1))
    return {error:'invalid_query',status:400};
  const mode=q.get('mode')??'synthetic';
  if(mode==='observed')return {error:'observed_unavailable',status:404};
  if(mode!=='synthetic')return {error:'invalid_mode',status:400};
  const date=q.get('date');
  if(date!==null){
    const ms=Date.parse(date+'T00:00:00Z');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date)
      return {error:'invalid_date',status:400};
    if(!dates.includes(date))return {error:'fixture_date_not_found',status:404};
  }
  return {date,search:url.search};
}
function check(ok){if(!ok)throw Error('Invalid air quality response');}
function same(a,b){
  if(b===null||typeof b!=='object')return check(a===b);
  check(a&&typeof a==='object'&&Array.isArray(a)===Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length);
  for(const [k,v] of Object.entries(b)){
    check(Object.hasOwn(a,k));
    same(a[k],v);
  }
}
function instant(s){
  check(typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(s));
  const ms=Date.parse(s);
  check(Number.isFinite(ms)&&new Date(ms).toISOString()===s.slice(0,-1)+'.000Z');
  return ms;
}
export function inHour(time,start,end){
  const t=instant(time),lo=instant(start),hi=instant(end);
  check(hi-lo===3600000);
  return lo<=t&&t<hi;
}
export function buildDay(date,cells,monitors){
  check(dates.includes(date)&&Array.isArray(cells)&&cells.length===9&&Array.isArray(monitors)&&monitors.length===4);
  for(const [i,c] of cells.entries()){
    const aod=c.aod;
    check(aod===null||(Number.isFinite(aod)&&aod>=0&&aod<=metrics.aod.scale));
    same(c,{id:'C'+i,lon:scene.center[0]+(i%3-1)*scene.cellSizeDeg,
      lat:scene.center[1]+(Math.floor(i/3)-1)*scene.cellSizeDeg,
      aod,qa:aod===null?'screened':'usable',retrievalUtc:date+'T06:20:00Z'});
  }
  for(const [i,m] of monitors.entries()){
    const pm25=m.pm25;
    check(pm25===null||(Number.isFinite(pm25)&&pm25>=0&&pm25<=metrics.pm25.scale));
    same(m,{...stations[i],pm25,startUtc:date+(i===2?'T07:00:00Z':'T06:00:00Z'),
      endUtc:date+(i===2?'T08:00:00Z':'T07:00:00Z')});
  }
  const matches = monitors.map((monitor) => {
    const cell = cells.find((c) => c.id === monitor.cell);
    const reason = monitor.pm25 === null ? "Missing monitor value"
      : !cell ? "Outside fixture grid" : cell.qa !== "usable" ? "Satellite retrieval screened"
      : !(inHour(cell.retrievalUtc,monitor.startUtc,monitor.endUtc))
      ? "Retrieval outside monitor averaging interval" : null;
    return { monitorId: monitor.id, candidateCellId: cell?.id ?? null, status: reason ?? "Paired",
      pm25: monitor.pm25, pairedAod: reason === null ? (cell?.aod ?? null) : null };
  });
  return { dataMode:"synthetic", schema: "p06-air-quality/v1", date, scene, metrics, cells, monitors, matches, summary: {
    usableCells: cells.filter((c) => c.qa === "usable").length, totalCells: cells.length,
    reportingMonitors: monitors.filter((m) => m.pm25 !== null).length, totalMonitors: monitors.length,
    matched: matches.filter((m) => m.status === "Paired").length,
  } };
}


export function validate(data,date=null){
  const expected=date===null?catalog:buildDay(date,data.cells,data.monitors);
  same(data,expected);
  check(new TextEncoder().encode(JSON.stringify(data)).length<=limit);
  return data;
}
export async function readBounded(response){
  const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let n=0,text='';
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      n+=value.byteLength;
      if(n>limit)throw Error('Oversize');
      text+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(text+decoder.decode());
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
