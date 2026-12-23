import {catalog,compare} from "../../../supabase/functions/p13-glacier/tracks.mjs";
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg";
for(const id of catalog().pairs)get("pair").add(new Option(id,id));
const num=v=>v===null?"—":v.toFixed(2);
function render(){
 const d=compare(get("pair").value),a=get("angle").valueAsNumber*Math.PI/180,b=get("pitch").valueAsNumber*Math.PI/180;
 function project(x,y,z){
   x=(x-380)/100;y=(y-144)/100;z=(z-55)/32;
   const u=x*Math.cos(a)-y*Math.sin(a),v=x*Math.sin(a)+y*Math.cos(a);
   const depth=v*Math.cos(b)+z*Math.sin(b),scale=68*17/(17+depth);
   return [410+u*scale,225+(v*Math.sin(b)-z*Math.cos(b))*scale,depth];
 }
 const plot=get("plot");plot.replaceChildren();
 function shape(tag,attrs,value){
   const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
   if(value)el.textContent=value;plot.append(el);
 }
 for(const kind of ["rock","ice"]){
   const line=d.observations.filter(r=>r.kind===kind).map(r=>project(r.x,r.y,r.relativeM).slice(0,2).join(","));
   shape("polyline",{points:line.join(" "),stroke:kind==="rock"?"#c8a974":"#86b9ca","stroke-dasharray":"4 5",fill:"none"});
 }
 const dots=d.observations.map(r=>({r,coords:project(r.x,r.y,r.relativeM)})).sort((a,b)=>b.coords[2]-a.coords[2]);
 for(const {r,coords:[cx,cy]} of dots){
   const fill=r.kind==="rock"?"#ffce83":r.correctedM===null?"#a4a8b5":r.correctedM<-.005?"#8cc9fe":r.correctedM>.005?"#ff9d7a":"#7de5c1";
   shape("circle",{cx,cy,r:8,fill,stroke:"#112132","stroke-width":2});
   shape("text",{x:cx+10,y:cy+4,fill:"#f5faff","font-size":12},r.name);
 }
 get("summary").textContent=d.start+" → "+d.end+" · "+d.controlCount+" usable controls · "+
   (d.offsetM===null?"corrected changes withheld":"median offset "+num(d.offsetM)+" m; subtracted from repeat change");
 get("rows").replaceChildren(...d.observations.map(r=>{
   const tr=document.createElement("tr");
   for(const v of [r.name,num(r.earlierM),num(r.laterM),num(r.rawDelta),num(r.correctedM),num(r.sigmaM===null?null:1.96*r.sigmaM),r.interpretation]){
     const td=document.createElement("td");td.textContent=v;tr.append(td);
   }return tr;
 }));
}
get("controls").addEventListener("submit",e=>e.preventDefault());get("controls").addEventListener("input",render);render();
