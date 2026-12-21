import {catalog,series} from "../../../supabase/functions/p16-ocean/level.mjs";
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg",cfg=catalog();
for(const date of cfg.dates)get("date").add(new Option(date,date));
const rad=d=>d*Math.PI/180;
function render(){
 const d=series(get("region").value,get("date").value),yaw=get("angle").valueAsNumber,g=get("plot"),onlyCommon=get("common").checked;
 function point(lon,lat,cm){
   const a=rad(lon-85+yaw),b=rad(lat),r=540+cm*2.8;
   const x=r*Math.cos(b)*Math.sin(a),y=r*Math.sin(b),z=r*Math.cos(b)*Math.cos(a);
   // Lift/tilt the curved mesh toward the viewer. Units are display units, not a globe scale.
   const tilt=rad(22),up=y*Math.cos(tilt)+z*Math.sin(tilt),depth=z*Math.cos(tilt)-y*Math.sin(tilt);
   return [380+x*.78,195-up*.78,depth];
 }
 const polygons=d.map.map(c=>{
   const cm=onlyCommon&&!c.inCommonSupport?null:c.cm,h=cfg.cellSizeDeg/2-.15;
   const coords=[[c.lon-h,c.lat-h],[c.lon+h,c.lat-h],[c.lon+h,c.lat+h],[c.lon-h,c.lat+h]].map(([lon,lat])=>point(lon,lat,cm??0));
   let fill="#8893a4";
   if(cm!==null)fill=cm<0?"hsl(207 77% "+(62-Math.min(Math.abs(cm),12))+"%)":"hsl(19 82% "+(72-Math.min(cm,12))+"%)";
   const polygon=document.createElementNS(ns,"polygon");
   polygon.setAttribute("points",coords.map(p=>p.slice(0,2).join(",")).join(" "));
   polygon.setAttribute("fill",fill);polygon.setAttribute("stroke","#354e68");
   const tip=document.createElementNS(ns,"title");tip.textContent=c.lat+"°, "+c.lon+"°: "+(cm===null?"unavailable":cm+" cm");polygon.append(tip);
   return {polygon,depth:coords.reduce((sum,p)=>sum+p[2],0)/4};
 });
 g.replaceChildren(...polygons.sort((a,b)=>a.depth-b.depth).map(item=>item.polygon));
 get("coverage").textContent=d.commonCells+"/"+d.totalCells+" cells valid on every date · "+Math.round(d.coverage*100)+"% of selected area";
 get("series").replaceChildren(...d.series.map(row=>{
   const tr=document.createElement("tr");
   for(const v of [row.date,row.validCells,row.meanCm===null?"Withheld":row.meanCm.toFixed(2)]){
     const td=document.createElement("td");td.textContent=v;tr.append(td);
   }return tr;
 }));
}
get("control").addEventListener("submit",e=>e.preventDefault());get("control").addEventListener("input",render);render();
