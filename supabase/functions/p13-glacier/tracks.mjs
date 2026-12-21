// Invented repeat-track point matches. No real glacier or instrument data.
export const meta=Object.freeze({schema:"p13-glacier/repeat-track-v1",synthetic:true,unit:"m",
  reference:"Shared fictional height datum",minimumControls:3,controlOffsetSigmaM:.35});
const targets=[
 ["C1",0,0,112,3112,"rock"],["C2",260,60,121,3121,"rock"],["C3",500,20,105,3105,"rock"],
 ["C4",680,80,96,3096,"rock"],["I1",70,195,103,3103,"ice"],["I2",260,237,94,3094,"ice"],
 ["I3",470,252,85,3085,"ice"],["I4",650,205,72,3072,"ice"],["I5",770,283,60,3060,"ice"],
];
const pairs={
 adequate:{start:"2023-08-25",end:"2025-08-28",shift:[.8,1,1.2,1,-2.8,-1.2,-.1,1.5,null]},
 sparse:{start:"2023-08-25",end:"2024-09-06",shift:[.2,null,null,.3,-1.1,-.4,.1,null,.2]},
};
export function catalog(){return {...meta,pairs:Object.keys(pairs)};}
export function compare(id){
 if(!Object.hasOwn(pairs,id))return null;
 const pair=pairs[id];
 const rows=targets.map(([name,x,y,relativeM,earlierM,kind],i)=>{
   const rawDelta=pair.shift[i];
   return {name,x,y,relativeM,kind,earlierM,laterM:rawDelta===null?null:earlierM+rawDelta,
     rawDelta,earlierSigmaM:.4,laterSigmaM:i%2===0?.5:.6};
 });
 const controls=rows.filter(r=>r.kind==="rock"&&r.rawDelta!==null).map(r=>r.rawDelta).sort((a,b)=>a-b);
 const mid=Math.floor(controls.length/2);
 const offsetM=controls.length<meta.minimumControls?null:controls.length%2?controls[mid]:(controls[mid-1]+controls[mid])/2;
 const observations=rows.map(r=>{
   const correctedM=r.kind!=="ice"||r.rawDelta===null||offsetM===null?null:r.rawDelta-offsetM;
   const sigmaM=correctedM===null?null:Math.hypot(r.earlierSigmaM,r.laterSigmaM,meta.controlOffsetSigmaM);
   return {...r,correctedM,sigmaM,interpretation:r.kind==="rock"?"offset control":r.rawDelta===null?"missing later sample":
     correctedM===null?"insufficient offset controls":Math.abs(correctedM)>1.96*sigmaM?"outside illustrative band":"within illustrative band"};
 });
 return {...meta,id,start:pair.start,end:pair.end,offsetM,controlCount:controls.length,observations};
}
