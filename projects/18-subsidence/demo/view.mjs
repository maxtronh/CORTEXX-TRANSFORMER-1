import {catalog,snapshot} from "../../../supabase/functions/p18-subsidence/los.mjs";
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg",m=catalog();
for(const track of m.tracks)get("track").add(new Option(track,track));
for(const date of m.dates)get("date").add(new Option(date,date));
get("date").value=m.dates[3];
for(const p of snapshot(m.tracks[0],m.dates[0]).observations)get("site").add(new Option(p.id,p.id));
get("site").value="P1";
function render(){
 const data=snapshot(get("track").value,get("date").value),g=get("plot"),a=get("angle").valueAsNumber*Math.PI/180;
 const selected=data.observations.find(p=>p.id===get("site").value);
 function point(x,y,z){
  const u=x*Math.cos(a)-y*Math.sin(a),v=x*Math.sin(a)+y*Math.cos(a),depth=.76*v+.65*z;
  const scale=107*13/(13+depth);return [390+u*scale,205+(.55*v-.83*z)*scale,depth];
 }
 g.replaceChildren();
 function add(tag,attrs,text){const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
   if(text)el.textContent=text;g.append(el);}
 add("polygon",{points:[[-2.2,-1.35],[2.2,-1.35],[2.2,1.6],[-2.2,1.6]].map(([x,y])=>point(x,y,0).slice(0,2).join(",")).join(" "),fill:"#344c62",stroke:"#72899c"});
 for(const p of [...data.observations].sort((a,b)=>point(b.x,b.y,0)[2]-point(a.x,a.y,0)[2])){
   const [x1,y1]=point(p.x,p.y,0),[cx,cy]=point(p.x,p.y,(p.relativeMm??0)/8);
   const fill=p.relativeMm===null?"#a0a3ad":p.relativeMm<0?"#8dd3ff":p.relativeMm>0?"#ffb794":"#8ae4c1";
   add("line",{x1,y1,x2:cx,y2:cy,stroke:fill,"stroke-width":3});
   add("circle",{cx,cy,r:9,fill,stroke:p.id===selected.id?"white":"#192a39","stroke-width":2});
   add("text",{x:cx+12,y:cy+4,fill:"white","font-size":13},p.id);
 }
 get("status").textContent=data.track+" · "+data.date+" · epoch "+data.epoch+
   (data.referenceMm===null?" · reference failed, relative values withheld":" · referenced to "+data.referenceId);
 get("caption").textContent=selected.id+" history on "+data.track+" track";
 get("rows").replaceChildren(...selected.history.map(row=>{
   const tr=document.createElement("tr");for(const v of [row.date,row.original,row.coherence.toFixed(2),row.relativeMm??"—",row.reason??"valid fixture"]){
     const td=document.createElement("td");td.textContent=v;tr.append(td);
   }return tr;
 }));
}
get("controls").addEventListener("submit",e=>e.preventDefault());get("controls").addEventListener("input",render);render();
