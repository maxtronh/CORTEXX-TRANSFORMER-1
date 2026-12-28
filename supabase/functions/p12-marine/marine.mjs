// Equal-area tiles in a fictional coastal region; no real observations.
export const meta=Object.freeze({schema:"p12-marine/ocean-color-v1",synthetic:true,width:6,height:5,
  measures:{chlorophyll:{unit:"mg/m³"},sst:{unit:"°C"},ratio:{unit:"× matched-month median"}},
  baselineYears:[2022,2023,2024],minYears:3});
Object.freeze(meta.baselineYears);
for(const metric of Object.values(meta.measures))Object.freeze(metric);
Object.freeze(meta.measures);
export function seasonalRatio(value,baseline){
  if(value!==null&&(!Number.isFinite(value)||value<0))throw RangeError();
  if(baseline!==null&&(!Number.isFinite(baseline)||baseline<=0))throw RangeError();
  if(value===null||baseline===null)return null;
  const ratio=value/baseline;
  if(!Number.isFinite(ratio))throw RangeError();
  return ratio;
}
const months=["2025-03","2025-09"];
const land=new Set([0,1,6,7,12,18]);
const missing={ "2025-03":{ch:[3,8,14],sst:[4,9]},
  "2025-09":{ch:[2,8,13,20],sst:[5,11,21,22]}};
const median=(xs)=>[...xs].sort((a,b)=>a-b)[Math.floor(xs.length/2)];
export function catalog(){return {...structuredClone(meta),months:months.slice()};}
export function selectMonth(month){
  if(!months.includes(month))return null;
  const fall=month.endsWith("-09");
  const masks=missing[month];
  const tiles=Array.from({length:meta.width*meta.height},(_,id)=>{
    const x=id%meta.width,y=Math.floor(id/meta.width);
    const isLand=land.has(id);
    if(isLand)return {id,x,y,land:true,chlorophyll:null,sst:null,ratio:null,baseline:null,baselineCount:0};
    const expected=(.23+(.10*(5-x))+.033*y)*(fall?1.55:1);
    const values=[expected*.88,expected*1.12,expected].slice(0,id===10||id===17?2:3);
    const baseline=values.length<meta.minYears?null:median(values);
    const signal=fall&&y>1&&x<4?1.45:((x+y)%3===0?.76:1.10);
    const chlorophyll=masks.ch.includes(id)?null:Math.round(expected*signal*1000)/1000;
    const sst=masks.sst.includes(id)?null:Math.round((23.6+(fall?3:0)+.15*x-.18*y)*10)/10;
    const ratio=seasonalRatio(chlorophyll,baseline);
    return {id,x,y,land:false,chlorophyll,sst,ratio,baseline,baselineCount:values.length};
  });
  const water=tiles.filter(t=>!t.land);
  const paired=water.filter(t=>t.chlorophyll!==null&&t.sst!==null);
  const mean=(vs)=>vs.length?vs.reduce((a,b)=>a+b,0)/vs.length:null;
  return {...structuredClone(meta),month,tiles,summary:{waterPixels:water.length,
    chlorophyllValid:water.filter(t=>t.chlorophyll!==null).length,sstValid:water.filter(t=>t.sst!==null).length,
    ratioValid:water.filter(t=>t.ratio!==null).length,pairedPixels:paired.length,
    pairedMeanChlorophyll:mean(paired.map(t=>t.chlorophyll)),pairedMeanSst:mean(paired.map(t=>t.sst))}};
}
