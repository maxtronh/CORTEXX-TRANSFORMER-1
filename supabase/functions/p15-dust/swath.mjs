// AOD and wind are independent fabricated fixtures. No real storm or place.
export const meta=Object.freeze({schema:"p15-dust/swath-v1",synthetic:true,rows:5,cols:7,
 cellKm:10,aodUnit:"dimensionless",windUnit:"m/s toward",minSharedPixels:18});
const frames=[
 {id:"a",utc:"2025-04-04T05:00:00Z",center:[1.7,2.5],masked:[2,9,25],wind:{east:9,north:2}},
 {id:"b",utc:"2025-04-04T08:00:00Z",center:[3.8,1.9],masked:[4,11,24],wind:{east:6,north:1}},
 {id:"c",utc:"2025-04-04T11:00:00Z",center:[4.3,1.3],masked:[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21],wind:null},
];
export function catalog(){return {...meta,frames:frames.map(({id,utc})=>({id,utc}))};}
function frame(f){
 const pixels=Array.from({length:meta.rows*meta.cols},(_,k)=>{
   const x=k%meta.cols,y=Math.floor(k/meta.cols);
   const aod=f.masked.includes(k)?null:Math.round(1000*(.12+.79*Math.exp(-((x-f.center[0])**2+(y-f.center[1])**2)/2.7)))/1000;
   return {x,y,aod};
 });
 return {id:f.id,utc:f.utc,wind:f.wind?{...f.wind}:null,pixels};
}
function centroid(pixels,indices){
 let w=0,e=0,n=0;
 for(const i of indices){
   const p=pixels[i],weight=Math.max(0,p.aod-.12);
   w+=weight;e+=p.x*meta.cellKm*weight;n-=p.y*meta.cellKm*weight;
 }
 return w>0?{eastKm:e/w,northKm:n/w}:null;
}
export function compare(earlier,later){
 const a=frames.find(f=>f.id===earlier),b=frames.find(f=>f.id===later);
 if(!a||!b||a.utc>=b.utc)return null;
 return diagnostic(frame(a),frame(b));
}

// Bounds apply to this synthetic display only. Coordinates are east and south indices.
export function diagnostic(first,second){
 for(const f of [first,second]){
   const spec=frames.find(t=>t.id===f.id);
   if(!spec||f.utc!==spec.utc||!Array.isArray(f.pixels)||f.pixels.length!==meta.rows*meta.cols)throw RangeError();
   if(f.wind!==null&&![f.wind?.east,f.wind?.north].every(v=>Number.isFinite(v)&&Math.abs(v)<=200))throw RangeError();
   for(const [i,p] of f.pixels.entries()){
     if(p.x!==i%meta.cols||p.y!==Math.floor(i/meta.cols))throw RangeError();
     if(p.aod!==null&&(!Number.isFinite(p.aod)||p.aod<0||p.aod>5))throw RangeError();
   }
 }
 if(first.utc>=second.utc)throw RangeError();
 const shared=first.pixels.flatMap((p,i)=>p.aod!==null&&second.pixels[i].aod!==null?[i]:[]);
 const c1=shared.length>=meta.minSharedPixels?centroid(first.pixels,shared):null;
 const c2=shared.length>=meta.minSharedPixels?centroid(second.pixels,shared):null;
 const shift=c1&&c2?{eastKm:c2.eastKm-c1.eastKm,northKm:c2.northKm-c1.northKm}:null;
 return {...meta,first,second,sharedCount:shared.length,earlierCentroid:c1,laterCentroid:c2,shift};
}
