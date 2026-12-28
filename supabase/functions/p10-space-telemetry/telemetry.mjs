// Fabricated readings from an imaginary empty instrument rack. No sample/organism data.
export const meta = Object.freeze({
  schema:"p10-space-telemetry/v1", synthetic:true, instrument:"Empty demonstration instrument rack",
  windowMinutes:15, variable:"enclosure hardware temperature", displayUnit:"°C", frame:"local rack layout",
});
const locations=[
  {id:"R1",x:0,y:0,z:0},{id:"R2",x:1,y:0,z:0},{id:"R3",x:2,y:0,z:0},
  {id:"R4",x:0,y:1,z:1},{id:"R5",x:1,y:1,z:1},{id:"R6",x:2,y:1,z:1},
];
const runs={
  A:{run:"A",utc:"2025-02-01T09:00:00Z",unit:"C",values:[21.1,22.4,20.7,22.1,21.9,22.4],
    checks:["pass","pass","pass","pass","pass","pass"]},
  B:{run:"B",utc:"2025-02-03T09:00:00Z",unit:"K",values:[294.75,294.85,294.45,null,294.65,295.35],
    checks:["pass","pass","pass","pass","unverified","pass"]},
  C:{run:"C",utc:"2025-02-05T09:00:00Z",unit:"C",values:[19.7,20.8,21.5,22.7,22.0,22.1],
    checks:["pass","pass","pass","pass","pass","pass"]},
};
export function catalog(){return {...meta,runs:Object.values(runs).map(({run,utc,unit})=>({run,utc,unit}))};}
const clean=value=>Number(value.toFixed(10))||0;
export function reading(r,j){
  if(!['K','C'].includes(r.unit)||!['pass','unverified'].includes(r.checks[j]))throw Error();
  if(r.values[j]!==null&&!Number.isFinite(r.values[j]))throw Error();
  const raw=r.values[j];
  const check=r.checks[j];
  const status=raw===null?"missing":check!=="pass"?"calibration-unverified":"comparable";
  return {raw,unit:r.unit,calibration:check,status,
    c:status!=="comparable"?null:clean(r.unit==="K"?raw-273.15:raw)};
}
export function compare(first,second){
  if(first===second || !Object.hasOwn(runs,first) || !Object.hasOwn(runs,second))return null;
  const a=runs[first],b=runs[second];
  const channels=locations.map((location,j)=>{
    const left=reading(a,j),right=reading(b,j);
    return {...location,left,right,deltaC:left.c===null||right.c===null?null:clean(right.c-left.c)};
  });
  const paired=channels.filter(({deltaC})=>deltaC!==null);
  return {...meta,first:a.run,second:b.run,firstStartUtc:a.utc,secondStartUtc:b.utc,
    pairCount:paired.length,totalChannels:channels.length,channels,
    pairedMeanDeltaC:paired.length?clean(paired.reduce((sum,c)=>sum+c.deltaC,0)/paired.length):null};
}
