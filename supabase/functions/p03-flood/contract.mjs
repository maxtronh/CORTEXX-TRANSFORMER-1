// Shared by the Edge Function and the browser. No geometry or fallback data.
export const bounds=[78.94,21.01,79.24,21.24];
export const eventId='nagpur-demo';
export const times={
  'demo-01':'2024-07-15T06:00:00Z',
  'demo-02':'2024-07-18T06:00:00Z',
  'demo-03':'2024-07-21T06:00:00Z'
};
export const limits={features:16,verticesPerRing:128,totalVertices:512,bytes:65536};
export const provenance={
  dataMode:'synthetic',synthetic:true,source:'Hand-authored demonstration fixture',
  qa:'Illustrative only. No satellite QA or reference validation.',
  coverage:'Fictional Nagpur grid only',crs:'OGC:CRS84',bounds,limits
};
export function parseRoute(req){
  if(req.method!=='GET')return {status:405,error:'method_not_allowed'};
  const u=new URL(req.url);
  const path=u.pathname.replace(/^\/(?:api\/|functions\/v1\/)?p03-flood(?=\/|$)/,'');
  if(!['/events','/extent'].includes(path))return {status:404,error:'unknown_route'};
  const q=u.searchParams;
  const required=path==='/extent'?['event','acquisition']:[];
  const allowed=[...required,'mode'];
  if(u.search.length>200||[...q.keys()].some(k=>!allowed.includes(k)||q.getAll(k).length!==1)
    ||required.some(k=>!q.get(k)))return {status:400,error:'invalid_query'};
  const mode=q.get('mode')??'synthetic';
  if(mode==='historical')return {status:404,error:'historical_unavailable'};
  if(mode!=='synthetic')return {status:400,error:'unknown_mode'};
  const id=q.get('acquisition');
  if(path==='/extent'&&(q.get('event')!==eventId||!Object.hasOwn(times,id)))
    return {status:404,error:'unknown_scene'};
  return {path,id,search:u.search};
}
function check(ok){if(!ok)throw Error('Invalid flood response');}
function metadata(m){
  check(m&&Object.entries(provenance).every(([k,v])=>k==='limits'
    ?Object.entries(v).every(([name,n])=>m.limits?.[name]===n)
    :JSON.stringify(m[k])===JSON.stringify(v)));
}
export function catalog(data){
  check(data?.dataMode==='synthetic'&&Array.isArray(data.events)&&data.events.length===1);
  const e=data.events[0];
  metadata(e);
  check(e.id===eventId&&Array.isArray(e.acquisitions)&&e.acquisitions.length===3);
  e.acquisitions.forEach((a,i)=>check(a.id===Object.keys(times)[i]&&a.acquiredAt===times[a.id]));
  return e;
}
function turn(a,b,c){
  return Math.sign((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]));
}
function intersects(a,b,c,d){
  return [0,1].every(k=>Math.max(Math.min(a[k],b[k]),Math.min(c[k],d[k]))<=
    Math.min(Math.max(a[k],b[k]),Math.max(c[k],d[k]))) &&
    turn(a,b,c)*turn(a,b,d)<=0&&turn(c,d,a)*turn(c,d,b)<=0;
}
function validateRing(r){
  check(Array.isArray(r)&&r.length>=4&&r.length<=limits.verticesPerRing);
  const [w,s,e,n]=bounds;
  for(const p of r)check(Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)
    &&p[0]>=w&&p[0]<=e&&p[1]>=s&&p[1]<=n);
  const last=r.length-1;
  check(r[0].every((v,i)=>v===r[last][i])&&new Set(r.slice(0,last).map(String)).size===last);
  let area=0;
  for(let i=0;i<last;i++){
    const a=r[i],b=r[i+1];
    area+=(a[0]-w)*(b[1]-s)-(a[1]-s)*(b[0]-w);
    for(let j=i+2;j<last;j++){
      if(i===0&&j===last-1)continue;
      check(!intersects(a,b,r[j],r[j+1]));
    }
  }
  check(Math.abs(area)>1e-12);
  return r.length;
}
export function validateExtent(data,id){
  check(Object.hasOwn(times,id)&&data?.type==='FeatureCollection'&&data.dataMode==='synthetic');
  const m=data.metadata;
  metadata(m);
  check(m.eventId===eventId&&m.acquisitionId===id&&m.acquiredAt===times[id]);
  const rows=data.features;
  check(Array.isArray(rows)&&rows.length<=limits.features);
  check(rows.length?m.availability==='available':['empty','no-data'].includes(m.availability));
  const seen=new Set();
  let vertices=0;
  for(const f of rows){
    check(f?.type==='Feature'&&typeof f.id==='string'&&/^[a-z0-9-]{1,40}$/.test(f.id)&&!seen.has(f.id));
    seen.add(f.id);
    check(f.properties?.synthetic===true&&f.properties.acquiredAt===m.acquiredAt);
    const g=f.geometry;
    // Reject holes and MultiPolygon explicitly. Never discard an interior ring.
    check(g?.type==='Polygon'&&Array.isArray(g.coordinates)&&g.coordinates.length===1);
    vertices+=validateRing(g.coordinates[0]);
    check(vertices<=limits.totalVertices);
  }
  check(new TextEncoder().encode(JSON.stringify(data)).length<=limits.bytes);
  return data;
}
export async function readJson(response){
  const reader=response.body?.getReader();
  check(reader);
  let size=0,text='';
  const decoder=new TextDecoder('utf-8',{fatal:true});
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>limits.bytes){await reader.cancel();throw Error('Oversize');}
      text+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(text+decoder.decode());
  }finally{reader.releaseLock();}
}
