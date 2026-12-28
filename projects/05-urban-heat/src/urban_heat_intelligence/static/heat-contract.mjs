// One browser, adapter and Edge contract for Nagpur synthetic v1.
export const dates=['all','2024-05-04','2025-05-12','2026-05-09'];
export const limit=750000;
export const study='Nagpur Pilot Urban Agglomeration (Synthetic Multi-Summer Fixture)';
const check=ok=>{if(!ok)throw Error('Invalid heat data');};
const shape=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&
  Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const within=(n,min,max)=>Number.isFinite(n)&&n>=min&&n<=max;
export async function readBounded(input){
  if(!input.body)throw Error();
  const reader=input.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let size=0,body='';
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>limit)throw RangeError('Too large');
      body+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(body+decoder.decode());
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export function validate(packet,expected){
  // The original undated exporter always represented all three dates.
  const keys=['version','study','data_mode','units','cells'];
  if(Object.hasOwn(packet??{},'date'))keys.push('date');
  check(shape(packet,keys));
  const date=keys.includes('date')?packet.date:'all';
  check(dates.includes(date)&&(expected===undefined||expected===date));
  const legacy=!keys.includes('date')&&packet.study==='Nagpur Pilot Urban Agglomeration';
  check(packet.version===1&&packet.data_mode==='synthetic_fixture'&&(packet.study===study||legacy));
  check(shape(packet.units,['lst','anomaly'])&&packet.units.lst==='°C'&&packet.units.anomaly==='°C difference');
  check(Array.isArray(packet.cells)&&packet.cells.length<=2500);
  const ids=new Set();
  for(const c of packet.cells){
    check(shape(c,['id','lat','lon','zone','mean_lst_c','mean_uhi_delta_c','valid_scenes','hotspot']));
    check(typeof c.id==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(c.id)&&!ids.has(c.id));
    ids.add(c.id);
    check(within(c.lat,21.02,21.26)&&within(c.lon,78.95,79.22));
    check(['urban_core','suburban','rural_buffer'].includes(c.zone)&&typeof c.hotspot==='boolean');
    check(Number.isInteger(c.valid_scenes)&&within(c.valid_scenes,0,date==='all'?3:1));
    if(c.valid_scenes===0){
      check(c.mean_lst_c===null&&c.mean_uhi_delta_c===null&&!c.hotspot);
    }else{
      check(within(c.mean_lst_c,-53.15,76.85)&&within(c.mean_uhi_delta_c,-130,130));
      check(!c.hotspot||c.zone!=='rural_buffer');
    }
  }
  check(new TextEncoder().encode(JSON.stringify(packet)).length<=limit);
  return {...packet,date,study};
}
export function summarize(input,expected){
  const p=validate(input,expected),valid=p.cells.filter(c=>c.valid_scenes>0);
  const mean=k=>valid.length?valid.reduce((sum,c)=>sum+c[k],0)/valid.length:null;
  return {version:1,data_mode:p.data_mode,date:p.date,cells:p.cells.length,
    valid_cells:valid.length,hotspots:valid.filter(c=>c.hotspot).length,
    mean_of_cell_means_lst_c:mean('mean_lst_c'),
    mean_of_cell_means_uhi_delta_c:mean('mean_uhi_delta_c'),
    aggregation:'Unweighted means of valid synthetic cells. Area coverage unknown.'};
}
export function verifySummary(actual,expected){
  check(shape(actual,Object.keys(expected))&&Object.keys(expected).every(k=>actual[k]===expected[k]));
}
