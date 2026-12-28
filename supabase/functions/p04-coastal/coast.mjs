// Synthetic coordinates are metres in an invented local frame, not WGS84.
export const uncertaintyBasis='Independent fixture errors assumed; not a validated positional error model';
export const transects=[{id:'T1',along:100},{id:'T2',along:250},{id:'T3',along:400}];
export const scenes=[
 {id:'demo-a',date:'2024-01-18',datum:'DEMO-0',tideM:0.30,sigmaM:3,line:[[0,32],[100,34],[250,44],[400,39],[500,35]]},
 {id:'demo-b',date:'2024-04-12',datum:'DEMO-0',tideM:0.32,sigmaM:4,line:[[0,34],[100,38],[250,41],[400,41],[500,38]]},
 {id:'demo-c',date:'2024-08-25',datum:'DEMO-0',tideM:0.78,sigmaM:4,line:[[0,41],[100,46],[250,49],[400,51],[500,48]]}
];
function crossing(line,target) {
 if(line.length<2 || line.some(([x,y],i)=>!Number.isFinite(x)||!Number.isFinite(y)||(i && x<=line[i-1][0]))) return null;
 for(let i=1;i<line.length;i++) {
  const [x1,y1]=line[i-1],[x2,y2]=line[i];
  if(x1<=target && target<=x2) return y1+(y2-y1)*(target-x1)/(x2-x1);
 }
 return null;
}
export function compare(first,second) {
 if(!first||!second||first.id===second.id) return null;
 const valid=first.datum===second.datum && [first.tideM,second.tideM,first.sigmaM,second.sigmaM].every(Number.isFinite)
   && first.sigmaM>=0 && second.sigmaM>=0;
 const difference=valid?Math.round(Math.abs(second.tideM-first.tideM)*1000)/1000:null;
 // Illustrative rejection threshold only. This is not a tide correction method.
 const comparable=valid&&difference<=0.15;
 const rows=transects.map(({id,along})=>{
  const baseline=crossing(first.line,along), selected=crossing(second.line,along);
  const ok=comparable&&baseline!==null&&selected!==null;
  return {id,along,baseline,selected,deltaM:ok? selected-baseline:null,
   combinedSigmaM:ok? Math.hypot(first.sigmaM,second.sigmaM):null};
 });
 return {synthetic:true,reference:'Invented local metre grid; positive shift is toward the synthetic sea',
  first:first.id,second:second.id,tideDifferenceM:difference,tideLimitM:0.15,comparable,
  reason:comparable?null:valid?'Tide difference exceeds the demo threshold.':'Datum or uncertainty metadata are incompatible.',
  uncertaintyBasis,rows};
}
