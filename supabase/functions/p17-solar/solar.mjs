// Fictional candidate points near central India. Not site measurements.
export const meta=Object.freeze({schema:"p17-solar/site-resource-v1",synthetic:true,
 parameter:"Daily global horizontal irradiation",unit:"kWh/m²/day",dayStandard:"UTC+05:30",
 minCommonFraction:.6});
const sites=[{id:"west",name:"Demo West",x:-1.7,y:.2},
 {id:"north",name:"Demo North",x:-.25,y:-.75},{id:"east",name:"Demo East",x:1.3,y:.25},
 {id:"south",name:"Demo South",x:.4,y:1.3}];
const windows={
 dry:{start:"2025-03-02",ghi:[[5.6,5.5,5.8,5.1,5.4],[5.1,5.4,5.5,5.4,5.7],[5.3,5.1,null,5.3,5.8],[4.9,4.8,5,4.6,5.1]]},
 cloudy:{start:"2025-08-02",ghi:[[3.6,null,3.1,4.1,3.7],[3.4,3,3.2,3.8,3.2],[null,null,2.5,3.1,3.5],[3.2,2.8,2.4,3.5,null]]},
};
const avg=values=>values.length?values.reduce((sum,v)=>sum+Math.round(v*10),0)/(10*values.length):null;
export function catalog(){return {...meta,windows:Object.keys(windows),sites:sites.map(({id,name})=>({id,name}))};}
export function summarize(id){
 if(!Object.hasOwn(windows,id))return null;
 return calculate(id,windows[id].ghi);
}
// Synthetic inputs are expressed to tenths. Sum integer tenths to preserve ties.
export function calculate(id,ghi){
 if(!Object.hasOwn(windows,id)||!Array.isArray(ghi)||ghi.length!==sites.length)throw RangeError();
 for(const row of ghi){
   if(!Array.isArray(row)||row.length!==5)throw RangeError();
   for(const v of row)if(v!==null&&(!Number.isFinite(v)||v<0||v>100||!Number.isInteger(v*10)))throw RangeError();
 }
 const w={start:windows[id].start,ghi},count=5;
 const localDates=Array.from({length:count},(_,idx)=>new Date(Date.parse(w.start+"T00:00:00Z")+86400000*idx).toISOString().slice(0,10));
 const commonIndices=localDates.flatMap((_,i)=>w.ghi.every(site=>site[i]!==null)?[i]:[]);
 const comparable=commonIndices.length/count>=meta.minCommonFraction;
 const results=sites.map((site,i)=>{
   const series=w.ghi[i],valid=series.filter(v=>v!==null);
   return {...site,observedDays:valid.length,
     availableDayMean:avg(valid),commonDayMean:comparable?avg(commonIndices.map(j=>series[j])):null,
     observations:localDates.map((localDate,j)=>({localDate,ghi:series[j],inCommon:commonIndices.includes(j)}))};
 });
 return {...meta,id,localDates,commonDates:commonIndices.map(i=>localDates[i]),comparable,results};
}
