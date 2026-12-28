// Fictional open-water temperature context, not actual coral/bleaching observations.
export const meta=Object.freeze({schema:"p14-reef/thermal-context-v1",synthetic:true,dailyUnit:"°C",
 exposureUnit:"°C·days above fixture baseline",windowDays:7});
const sites=[
 {id:"inner",name:"Demo Inner Shelf",x:0,y:0,depth:3,baseline:28.3},
 {id:"rim",name:"Demo Outer Rim",x:1,y:-.5,depth:7,baseline:28.0},
 {id:"channel",name:"Demo Channel",x:2,y:.2,depth:11,baseline:27.9},
 {id:"slope",name:"Demo Seaward Slope",x:3,y:1,depth:16,baseline:27.7},
];
const windows={
  "2025-07-07":[[28.1,28.3,28.6,28.6,28.9,29.1,29.2],[27.9,28.0,28.0,28.4,28.7,28.9,29.0],[27.6,27.7,27.8,27.9,28.0,28.2,28.1],[27.4,27.6,27.6,27.7,27.6,27.8,27.9]],
  "2025-07-14":[[29.1,29.2,29.3,29.0,29.0,28.9,28.8],[29.0,29.1,29.0,null,28.9,28.6,28.5],[28.4,28.5,28.8,28.9,28.8,28.7,28.7],[27.9,28.0,28.0,28.1,28.0,27.9,27.8]],
};
export function catalog(){return {...meta,windows:Object.keys(windows)};}
export function windowFor(endDate){
 if(!Object.hasOwn(windows,endDate))return null;
 const start=Date.parse(endDate+"T00:00:00Z")-6*86400000;
 const entries=sites.map((site,i)=>{
   const daily=windows[endDate][i].map((sst,j)=>({
     utcDate:new Date(start+j*86400000).toISOString().slice(0,10),sst,
     excess:sst===null?null:Math.max(0,Math.round(sst*10)-Math.round(site.baseline*10))/10,
     qa:sst===null?"masked":"fixture-valid",
   }));
   const validDays=daily.filter(d=>d.excess!==null).length;
   return {...site,daily,validDays,cumulativeExcess:validDays===meta.windowDays?
     daily.reduce((sum,d)=>sum+Math.round(10*d.excess),0)/10:null};
 });
 return {...meta,windowStart:new Date(start).toISOString().slice(0,10),endDate,entries};
}
