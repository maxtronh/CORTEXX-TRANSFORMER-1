import {catalog,summary} from "../../../supabase/functions/p19-forest-carbon/forest.mjs";
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg";
for(const s of catalog().strata)get("stratum").add(new Option(s,s));
const fmt=v=>v===null?"—":v;
function render(){
 const d=summary(get("stratum").value),layer=get("layer").value,a=get("angle").valueAsNumber*Math.PI/180,g=get("plot"),faces=[];
 function pt(x,y,z){
   const u=x*Math.cos(a)-y*Math.sin(a),v=x*Math.sin(a)+y*Math.cos(a),depth=v*.77+z*.64,f=116*14/(14+depth);
   return [400+u*f,248+(.56*v-.82*z)*f,depth];
 }
 function add(tag,attrs,value){const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
   if(value)el.textContent=value;g.append(el);}
 function face(coords,fill){const pts=coords.map(p=>pt(...p));faces.push({pts,fill,depth:pts.reduce((s,p)=>s+p[2],0)/pts.length});}
 function corners(x,y,r,z){return [[x-r,y-r,z],[x+r,y-r,z],[x+r,y+r,z],[x-r,y+r,z]];}
 g.replaceChildren();
 add("polygon",{points:[[-2.0,-1.45],[1.9,-1.45],[1.9,1.4],[-2,1.4]].map(([x,y])=>pt(x,y,-.03).slice(0,2).join(",")).join(" "),
   fill:"#304a52",stroke:"#6a858d"});
 for(const p of d.footprints){
   const val=p[layer],z=val===null?0:val/(layer==="density"?105:16),r=.18*Math.sqrt(p.areaHa/.07);
   const base=corners(p.x,p.y,r,0),top=corners(p.x,p.y,r,z);
   if(z>0)for(let i=0;i<4;i++){const j=(i+1)%4;face([base[i],base[j],top[j],top[i]],i%2?"#31776b":"#285e55");}
   face(top,val===null?"#9295a4":"#9be5b5");
 }
 for(const f of faces.sort((a,b)=>b.depth-a.depth))add("polygon",{points:f.pts.map(p=>p.slice(0,2).join(",")).join(" "),fill:f.fill,stroke:"#294556"});
 for(const p of d.footprints){
   const val=p[layer],[x,y]=pt(p.x,p.y,val===null?0:val/(layer==="density"?105:16));
   add("text",{x,y:y-9,"text-anchor":"middle",fill:"white","font-size":13},p.id);
 }
 const avg=d.sampledMeanDensity===null?"density mean withheld":"sampled density "+d.sampledMeanDensity.toFixed(1)+
   " ± "+d.illustrativeMeanSigma.toFixed(1)+" Mg/ha (illustrative σ)";
 get("summary").textContent=d.usableBiomassCount+"/"+d.candidateCount+" usable density footprints · "+
   d.sampledBiomassAreaHa.toFixed(2)+" ha sampled · "+avg;
 get("rows").replaceChildren(...d.footprints.map(p=>{
   const tr=document.createElement("tr");for(const value of [p.id,p.stratum,p.areaHa,fmt(p.heightM),fmt(p.density),fmt(p.sigma),p.qa]){
     const td=document.createElement("td");td.textContent=value;tr.append(td);
   }return tr;
 }));
}
get("controls").addEventListener("submit",e=>e.preventDefault());get("controls").addEventListener("input",render);render();
