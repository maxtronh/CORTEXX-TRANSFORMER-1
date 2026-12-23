import {catalog,summarize} from "../../../supabase/functions/p17-solar/solar.mjs";
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg";
for(const id of catalog().windows)get("window").add(new Option(id,id));
const fmt=v=>v===null?"—":v.toFixed(2);
function render(){
 const d=summarize(get("window").value),a=get("angle").valueAsNumber*Math.PI/180,g=get("plot"),faces=[];
 function point(x,y,z){
   const u=x*Math.cos(a)-y*Math.sin(a),v=x*Math.sin(a)+y*Math.cos(a),depth=.76*v+.63*z,scale=118*13/(13+depth);
   return [405+u*scale,265+(.58*v-.83*z)*scale,depth];
 }
 function face(coords,fill){const points=coords.map(p=>point(...p));faces.push({points,fill,depth:points.reduce((s,p)=>s+p[2],0)/points.length});}
 function square(x,y,w,z){return [[x-w,y-w,z],[x+w,y-w,z],[x+w,y+w,z],[x-w,y+w,z]];}
 g.replaceChildren();
 function polygon(points,fill,stroke){
   const el=document.createElementNS(ns,"polygon");el.setAttribute("points",points.map(p=>p.slice(0,2).join(",")).join(" "));
   el.setAttribute("fill",fill);el.setAttribute("stroke",stroke);g.append(el);
 }
 polygon([[-2.1,-1.3],[1.9,-1.3],[1.9,1.75],[-2.1,1.75]].map(([x,y])=>point(x,y,-.055)),"#344e5a","#58738b");
 for(const s of d.results){
   const h=s.commonDayMean===null?0:s.commonDayMean/4,base=square(s.x,s.y,.25,0),top=square(s.x,s.y,.25,h);
   for(let i=0;h>0&&i<4;i++){const j=(i+1)%4;face([base[i],base[j],top[j],top[i]],i%2?"#9c6d32":"#b28548");}
   face(top,h===0?"#a1a5b1":"#ffd88b");
 }
 for(const f of faces.sort((a,b)=>b.depth-a.depth))polygon(f.points,f.fill,"#43536a");
 for(const s of d.results){
   const [x,y]=point(s.x,s.y,(s.commonDayMean??0)/4);
   const label=document.createElementNS(ns,"text");label.setAttribute("x",x);label.setAttribute("y",y-14);
   label.setAttribute("text-anchor","middle");label.setAttribute("fill","white");label.textContent=s.name;g.append(label);
 }
 get("status").textContent=d.commonDates.length+"/"+d.localDates.length+" common days · "+d.dayStandard+
   (d.comparable?" · comparable means shown":" · comparable means withheld");
 const head=document.createElement("tr");
 for(const v of ["Site",...d.localDates,"Observed days","Available mean","Common-day mean"]){
   const th=document.createElement("th");th.scope="col";th.textContent=v;head.append(th);
 }
 get("head").replaceChildren(head);
 get("rows").replaceChildren(...d.results.map(s=>{
   const tr=document.createElement("tr");
   for(const v of [s.name,...s.observations.map(o=>fmt(o.ghi)),s.observedDays,fmt(s.availableDayMean),fmt(s.commonDayMean)]){
     const td=document.createElement("td");td.textContent=v;tr.append(td);
   }return tr;
 }));
}
get("controls").addEventListener("submit",e=>e.preventDefault());get("controls").addEventListener("input",render);render();
