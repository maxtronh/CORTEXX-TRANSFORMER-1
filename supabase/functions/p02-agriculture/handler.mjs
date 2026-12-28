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
export function buildHandler({fetchPower=fetch, now=Date.now}={}) {
  return async req => {
    const u=new URL(req.url);
    const path=u.pathname.replace(/^\/(?:functions\/v1\/)?p02-agriculture(?=\/|$)/,'');
    if (req.method !== 'GET') return reply({error:'Method not allowed'},405);
    if (path === '/presets') return reply({presets:[PRESET]});
    if (path !== '/weather') return reply({error:'Not found'},404);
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
      const upstream=await fetchPower(POWER+'?'+query,{signal:AbortSignal.timeout(12000),headers:{Accept:'application/json'},redirect:'error'});
      if (!upstream.ok) throw Error('upstream');
      const raw=await upstream.text();
      if (raw.length>512000) throw Error('upstream size');
      const p=JSON.parse(raw);
      const units=p.parameters;
      if (!['C','°C'].includes(units?.T2M?.units) || units?.PRECTOTCORR?.units !== 'mm/day' ||
          p.header?.time_standard !== 'UTC') throw Error('upstream metadata');
      const s=p.properties?.parameter;
      if (!s?.T2M || !s?.PRECTOTCORR) throw Error('upstream parameters');
      const measure=v=>Number.isFinite(v) && v!==-999 && v!==p.header.fill_value?v:null;
      const observations=[];
      for(let d=first;d<=last;d+=DAY){
        const date=new Date(d).toISOString().slice(0,10);
        observations.push({date,temperature_c:measure(s.T2M[key(date)]),rainfall_mm:measure(s.PRECTOTCORR[key(date)])});
      }
      return reply({preset:PRESET,start,end,source:'NASA POWER',time_standard:'UTC',
        units:{temperature_c:'°C',rainfall_mm:'mm/day'},observations});
    } catch { return reply({error:'NASA POWER data unavailable.'},502); }
  };
}
