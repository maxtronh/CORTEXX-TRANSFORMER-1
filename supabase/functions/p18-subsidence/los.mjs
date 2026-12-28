// Demonstration of reporting fictional line-of-sight data, not SAR processing.
export const meta=Object.freeze({schema:"p18-subsidence/los-v1",synthetic:true,unit:"mm",
 sign:"Positive toward the sensor",referenceId:"R0",demoMinCoherence:.65});
const dates=["2025-02-01","2025-02-13","2025-02-25","2025-03-09"];
const points=[{id:"R0",x:-1.8,y:-.4},{id:"P1",x:-.9,y:.5},{id:"P2",x:.4,y:-.9},{id:"P3",x:1.7,y:.4},{id:"P4",x:.7,y:1.2}];
const tracks={
 ascending:{los:[[0,1,2,1],[0,-3,-6,-8],[0,0,1,1],[0,5,7,8],[0,1,2,2]],
 coherence:[[.85,.83,.79,.81],[.8,.74,.72,.7],[.8,.82,.83,.81],[.9,.85,.84,.8],[.8,.66,.59,.71]]},
 descending:{los:[[0,-1,0,2],[0,-2,-1,-4],[0,1,2,2],[0,-3,-5,-6],[0,1,1,2]],
 coherence:[[.83,.79,.52,.80],[.76,.71,.71,.7],[.8,.82,.8,.79],[.8,.8,.79,.81],[.78,.72,.7,.71]]},
};
export function catalog(){return {...meta,tracks:Object.keys(tracks),dates:dates.slice()};}
export function relative(original,coherence,reference,referenceCoherence){
 if(![original,reference].every(v=>Number.isFinite(v)&&Math.abs(v)<=10000)||
    ![coherence,referenceCoherence].every(v=>Number.isFinite(v)&&v>=0&&v<=1))throw RangeError();
 const reason=referenceCoherence<meta.demoMinCoherence?'reference failed fixture gate':
   coherence<meta.demoMinCoherence?'pixel coherence below fixture gate':null;
 return {original,coherence,relativeMm:reason===null?original-reference:null,reason};
}
export function snapshot(track,date){
 if(!Object.hasOwn(tracks,track)||!dates.includes(date))return null;
 const source=tracks[track],k=dates.indexOf(date);
 const reference=source.coherence[0][k]>=meta.demoMinCoherence?source.los[0][k]:null;
 function at(i,j){
   const original=source.los[i][j],coherence=source.coherence[i][j];
   return {date:dates[j],...relative(original,coherence,source.los[0][j],source.coherence[0][j])};
 }
 const observations=points.map((p,i)=>({...p,...at(i,k),history:dates.map((_,j)=>at(i,j))}));
 return {...meta,track,date,epoch:dates[0],referenceMm:reference,observations};
}
