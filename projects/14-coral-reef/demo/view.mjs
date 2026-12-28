import {catalog,windowFor} from "../../../supabase/functions/p14-reef/heat.mjs";
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg";
const windows=catalog().windows;
for(const end of windows)get("window").add(new Option(end,end));
for(const site of windowFor(windows[0]).entries)get("site").add(new Option(site.name,site.id));
const num=v=>v===null?"—":v.toFixed(1);
function render(){
  const d=windowFor(get("window").value),az=get("az").valueAsNumber*Math.PI/180;
  const site=d.entries.find(s=>s.id===get("site").value),plot=get("plot");
  function project(x,y,depth){
    x-=1.5;y-=.25;
    const u=x*Math.cos(az)-y*Math.sin(az),v=x*Math.sin(az)+y*Math.cos(az);
    const scale=120*11/(11+v);
    return [390+u*scale,105+(v*.46+depth/13)*scale,v];
  }
  function shape(tag,attrs,value){
    const el=document.createElementNS(ns,tag);
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
    if(value)el.textContent=value;plot.append(el);
  }
  plot.replaceChildren();
  const surface=[[-.5,-1,0],[3.5,-1,0],[3.5,1.5,0],[-.5,1.5,0]];
  shape("polygon",{points:surface.map(p=>project(...p).slice(0,2).join(",")).join(" "),fill:"#1b526b",stroke:"#6faabd"});
  const track=d.entries.map(s=>project(s.x,s.y,s.depth).slice(0,2).join(",")).join(" ");
  shape("polyline",{points:track,fill:"none",stroke:"#a2b7c5","stroke-dasharray":"5 5"});
  for(const s of [...d.entries].sort((a,b)=>project(b.x,b.y,b.depth)[2]-project(a.x,a.y,a.depth)[2])){
     const [cx,cy]=project(s.x,s.y,s.depth),[tx,ty]=project(s.x,s.y,0);
     const heat=s.cumulativeExcess,fill=heat===null?"#989caa":"hsl("+(170-20*Math.min(heat,7))+" 81% 70%)";
     shape("line",{x1:tx,y1:ty,x2:cx,y2:cy,stroke:"#8aaaae","stroke-dasharray":"3 4"});
     shape("circle",{cx,cy,r:11,fill,stroke:s.id===site.id?"#fff":"#172b3c","stroke-width":"2"});
     shape("text",{x:cx+14,y:cy+3,fill:"#f0f8ff","font-size":"12"},s.id);
  }
  const summary=site.cumulativeExcess===null?"7-day total withheld":"7-day excess "+num(site.cumulativeExcess)+" °C·days";
  get("summary").textContent=site.name+" · "+site.validDays+"/7 valid days · "+summary+" · baseline "+num(site.baseline)+" °C";
  get("rows").replaceChildren(...site.daily.map(row=>{
    const tr=document.createElement("tr");for(const v of [row.utcDate,num(row.sst),num(row.excess),row.qa]){
      const td=document.createElement("td");td.textContent=v;tr.append(td);
    }return tr;
  }));
}
get("control").addEventListener("submit",e=>e.preventDefault());get("control").addEventListener("input",render);render();
