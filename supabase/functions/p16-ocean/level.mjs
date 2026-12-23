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
 const sample=(id,i)=>gaps[i].includes(id)?null:Math.round(10*(-7+.43*id+2*i+2.3*Math.sin(id*.6+i)))/10;
 const support=cells.filter(c=>times.every((_,i)=>sample(c.id,i)!==null));
 const totalArea=cells.reduce((s,c)=>s+c.area,0),commonArea=support.reduce((s,c)=>s+c.area,0);
 const coverage=commonArea/totalArea;
 const allowed=coverage>=meta.minCommonAreaFraction;
 const rowsOut=times.map((date,i)=>({
   date,validCells:cells.filter(c=>sample(c.id,i)!==null).length,
   meanCm:allowed?support.reduce((s,c)=>s+c.area*sample(c.id,i),0)/commonArea:null,
 }));
 const month=times.indexOf(date);
 return {...meta,region,date,coverage,commonCells:support.length,totalCells:cells.length,series:rowsOut,
   map:cells.map(c=>({...c,cm:sample(c.id,month),inCommonSupport:support.some(s=>s.id===c.id)}))};
}
