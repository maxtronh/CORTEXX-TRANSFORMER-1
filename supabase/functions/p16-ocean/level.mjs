// Invented sea level anomalies; all snapshots share a fictional mean sea surface datum.
export const meta=Object.freeze({schema:"p16-ocean/sea-level-v1",synthetic:true,
 variable:"Sea level anomaly",unit:"cm relative to a fictional mean sea surface",
 cellSizeDeg:5,rows:4,cols:6,minCommonAreaFraction:.50});
const rows=[-15,-20,-25,-30];
const times=["2025-01-15","2025-02-15","2025-03-15","2025-04-15"];
const gaps=[[2,3],[2,5,12],[2,5,18,19],[2,3,11,20]];
const rad=d=>d*Math.PI/180;
export function catalog(){return {...meta,dates:times.slice(),regions:["north","south","all"]};}
function geography(){
 return rows.flatMap((lat,y)=>Array.from({length:meta.cols},(_,x)=>{
   const half=meta.cellSizeDeg/2;
   const area=Math.sin(rad(lat+half))-Math.sin(rad(lat-half)); // common longitude width cancels
   return {id:y*meta.cols+x,lon:72.5+x*5,lat,area,band:y<2?"north":"south"};
 }));
}
export function series(region,date){
 if(!catalog().regions.includes(region)||!times.includes(date))return null;
 const cells=geography().filter(c=>region==="all"||c.band===region);
 const sample=(id,i)=>gaps[i].includes(id)?null:Math.round(10*(-7+.43*id+2*i+2.3*Math.sin(id*.6+i)))/10||0;
 const values=times.map((_,i)=>cells.map(c=>sample(c.id,i)));
 const {coverage,indices,series:rowsOut}=weighted(cells.map(c=>c.area),values);
 const month=times.indexOf(date);
 return {...meta,region,date,coverage,commonCells:indices.length,totalCells:cells.length,series:rowsOut,
   map:cells.map((c,k)=>({...c,cm:values[month][k],inCommonSupport:indices.includes(k)}))};
}

// Area factors are proportional to spherical area because longitude width is fixed.
export function weighted(weights,values){
 const size=weights.length;
 if(!size||size>24||values.length!==4)throw RangeError();
 for(const w of weights)if(!Number.isFinite(w)||w<=0||w>2)throw RangeError();
 for(const snapshot of values){
   if(snapshot.length!==size)throw RangeError();
   for(const v of snapshot)if(v!==null&&(!Number.isFinite(v)||Math.abs(v)>1000))throw RangeError();
 }
 const indices=weights.flatMap((_,i)=>values.every(row=>row[i]!==null)?[i]:[]);
 const common=indices.reduce((sum,i)=>sum+weights[i],0);
 const coverage=common/weights.reduce((a,b)=>a+b,0);
 const allowed=common>0&&coverage>=meta.minCommonAreaFraction;
 return {coverage,indices,series:values.map((row,i)=>({
   date:times[i],validCells:row.filter(v=>v!==null).length,
   meanCm:allowed?indices.reduce((sum,k)=>sum+weights[k]*row[k],0)/common:null
 }))};
}
