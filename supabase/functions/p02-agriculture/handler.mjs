const POWER = 'https://power.larc.nasa.gov/api/temporal/daily/point';
const PRESET = {id:'nagpur',name:'Nagpur, India',lat:21.1458,lon:79.0882,bounds:[78.2,20.5,80,22]};
const DAY = 86400000;
function parseDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s ?? '')) return NaN;
  const n = Date.parse(s + 'T00:00:00Z');
  return Number.isFinite(n) && new Date(n).toISOString().slice(0,10) === s ? n : NaN;
}
function reply(body,status=200) {
  return Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
}
async function boundedJson(response) {
  const reader=response.body?.getReader();
  if (!reader) throw Error();
  let bytes=0, raw='';
  const decoder=new TextDecoder('utf-8',{fatal:true});
  try {
    while(true){
      const {done,value}=await reader.read();
      if(done) break;
      bytes+=value.byteLength;
      if(bytes>512000){await reader.cancel();throw Error();}
      raw+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(raw+decoder.decode());
  } finally {reader.releaseLock();}
}
const record=x=>x!==null && typeof x==='object' && !Array.isArray(x);
export function buildHandler({fetchPower=fetch, now=Date.now, authorize, synthetic=false}={}) {
  return async req => {
    const u=new URL(req.url);
    const path=u.pathname.replace(/^\/(?:functions\/v1\/)?p02-agriculture(?=\/|$)/,'');
    if (req.method !== 'GET') return reply({error:'Method not allowed'},405);
    if (!['/weather','/presets'].includes(path)) return reply({error:'Not found'},404);
    try {
      const user=await authorize?.(req);
      if(typeof user?.id!=='string'||!user.id.trim()||user.is_anonymous!==false)
        return reply({error:'Sign in required'},401);
    } catch { return reply({error:'Authentication unavailable'},503); }
    const keys=path==='/weather'?['preset','start','end']:[];
    if([...u.searchParams.keys()].length!==keys.length || keys.some(k=>u.searchParams.getAll(k).length!==1))
      return reply({error:'Invalid query'},400);
    if (path === '/presets') return reply({presets:[PRESET],synthetic});
    if (u.searchParams.get('preset') !== PRESET.id) return reply({error:'Unknown regional preset'},404);
    const start=u.searchParams.get('start'), end=u.searchParams.get('end');
    const first=parseDate(start), last=parseDate(end);
    const today=parseDate(new Date(now()).toISOString().slice(0,10));
    if (!Number.isFinite(first) || !Number.isFinite(last) || first < Date.UTC(1981,0,1) ||
        last >= today || last < first || (last-first)/DAY >= 90) {
      return reply({error:'Choose 1–90 historical UTC dates starting in 1981 or later.'},422);
    }
    const key=s=>s.replaceAll('-','');
    const query=new URLSearchParams({parameters:'T2M,PRECTOTCORR',community:'AG',latitude:String(PRESET.lat),
      longitude:String(PRESET.lon),start:key(start),end:key(end),format:'JSON','time-standard':'UTC'});
    try {
      const upstream=await fetchPower(POWER+'?'+query,{signal:AbortSignal.any([req.signal,AbortSignal.timeout(12000)]),headers:{Accept:'application/json'},redirect:'error'});
      if (!upstream.ok) throw Error('upstream');
      const p=await boundedJson(upstream);
      const units=p.parameters;
      if (!['C','°C'].includes(units?.T2M?.units) || units?.PRECTOTCORR?.units !== 'mm/day' ||
          p.header?.time_standard !== 'UTC') throw Error('upstream metadata');
      const s=p.properties?.parameter;
      if (!record(s?.T2M) || !record(s?.PRECTOTCORR)) throw Error('upstream parameters');
      const fill=p.header.fill_value;
      if(fill!=null && (!Number.isFinite(Number(fill)) || Number(fill)>=0)) throw Error();
      const measure=v=>Number.isFinite(v) && v!==-999 && (fill==null || v!==Number(fill))?v:null;
      const observations=[];
      for(let d=first;d<=last;d+=DAY){
        const date=new Date(d).toISOString().slice(0,10);
        const rain=measure(s.PRECTOTCORR[key(date)]);
        observations.push({date,temperature_c:measure(s.T2M[key(date)]),rainfall_mm:rain!==null && rain>=0?rain:null});
      }
      return reply({preset:PRESET,start,end,source:'NASA POWER',synthetic,parameters:['T2M','PRECTOTCORR'],community:'AG',time_standard:'UTC',
        units:{temperature_c:'°C',rainfall_mm:'mm/day'},observations});
    } catch { return reply({error:'NASA POWER data unavailable.'},502); }
  };
}
