import {read} from './contract.mjs';
let d;
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg";
const fmt=v=>v===null?"—":v;
function render(){
 if(!d)return;
 const layer=get("layer").value,a=get("angle").valueAsNumber*Math.PI/180,g=get("plot"),faces=[];
 function pt(x,y,z){
   const u=x*Math.cos(a)-y*Math.sin(a),v=x*Math.sin(a)+y*Math.cos(a),depth=v*.77+z*.64,f=85*14/(14+depth);
   return [400+u*f,213+(.56*v-.82*z)*f,depth];
 }
 function add(tag,attrs,value){const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
   if(value)el.textContent=value;g.append(el);}
 function face(coords,fill,id){const pts=coords.map(p=>pt(...p));faces.push({pts,fill,id,depth:pts.reduce((s,p)=>s+p[2],0)/pts.length});}
 function corners(x,y,r,z){return [[x-r,y-r,z],[x+r,y-r,z],[x+r,y+r,z],[x-r,y+r,z]];}
 g.replaceChildren();
 add("polygon",{points:[[-2.0,-1.45],[1.9,-1.45],[1.9,1.4],[-2,1.4]].map(([x,y])=>pt(x,y,-.03).slice(0,2).join(",")).join(" "),
   fill:"#304a52",stroke:"#6a858d"});
 for(const p of d.footprints){
   const val=p[layer],z=val===null?0:val/(layer==="density"?105:16),r=.18*Math.sqrt(p.areaHa/.07);
   const base=corners(p.x,p.y,r,0),top=corners(p.x,p.y,r,z);
   if(z>0)for(let i=0;i<4;i++){const j=(i+1)%4;face([base[i],base[j],top[j],top[i]],i%2?"#31776b":"#285e55");}
   face(top,val===null?"#9295a4":"#9be5b5",p.id);
 }
 for(const f of faces.sort((a,b)=>b.depth-a.depth))add("polygon",{...(f.id?{"data-id":f.id}:{}),points:f.pts.map(p=>p.slice(0,2).join(",")).join(" "),fill:f.fill,stroke:"#294556"});
 for(const p of d.footprints){
   const val=p[layer],[x,y]=pt(p.x,p.y,val===null?0:val/(layer==="density"?105:16));
   add("text",{x,y:y-9,"text-anchor":"middle",fill:"white","font-size":13},p.id);
 }
 const avg=d.sampledMeanDensity===null?"density mean withheld":"sampled density "+d.sampledMeanDensity.toFixed(6)+
   " ± "+d.illustrativeMeanSigma.toFixed(6)+" Mg/ha (illustrative σ)";
 get("legend").textContent=(layer==="density"?"Dry aboveground biomass (Mg/ha)":"Canopy height (m)")+
   " / Green: available / Grey: unavailable";
 get("summary").textContent="Synthetic "+d.stratum+" / Dry aboveground biomass / "+d.usableBiomassCount+"/"+d.candidateCount+" usable density footprints · "+
   d.sampledBiomassAreaHa.toFixed(2)+" ha sampled · "+avg;
 get("rows").replaceChildren(...d.footprints.map(p=>{
   const tr=document.createElement("tr");for(const value of [p.id,p.stratum,p.areaHa,fmt(p.heightM),fmt(p.density),fmt(p.sigma),p.qa]){
     const td=document.createElement("td");td.textContent=value;tr.append(td);
   }return tr;
 }));
}
get("controls").addEventListener("submit",e=>e.preventDefault());
const local=document.documentElement.dataset.preview==='yes';
const picker=get('stratum');
let revision=0,pending,timer,expiry=0;
function clear(message){
  revision++;
  pending?.abort();
  d=null;
  for(const id of ['plot','legend','rows'])get(id).replaceChildren();
  get('summary').textContent=message;
}
function stop(){
  clearTimeout(timer);
  expiry=0;
  clear('Application sign-in required.');
  picker.replaceChildren();
  get('reload').disabled=true;
}
function active(){
  if(local||Date.now()<expiry)return true;
  stop();return false;
}
async function load(){
  if(!active())return;
  clear('Loading synthetic footprints...');
  const rev=revision;
  pending=new AbortController();
  const {signal}=pending;
  const timeout=setTimeout(()=>{if(rev===revision)clear('Timed out.');},12000);
  async function request(id){
    const suffix=id?'?stratum='+encodeURIComponent(id):'';
    const res=await fetch('/api/p19-forest-carbon'+suffix,
      {signal,cache:'no-store',mode:'same-origin',redirect:'error'});
    if(rev!==revision)throw Error();
    if(!local&&[401,403].includes(res.status))stop();
    return read(res,id);
  }
  try{
    if(!picker.length){
      const catalog=await request(null);
      if(rev!==revision||!active())return;
      for(const id of catalog.strata)picker.add(new Option(id,id));
    }
    const result=await request(picker.value);
    if(rev!==revision||!active())return;
    d=result;
    render();
  }catch{
    if(rev===revision)clear('Footprints unavailable or invalid.');
  }finally{clearTimeout(timeout);}
}
picker.onchange=get('reload').onclick=load;
get('angle').oninput=get('layer').oninput=render;
let identity;
window.addEventListener('cortex:session',({detail})=>{
  if(local)return;
  const next=detail?.identityVersion;
  if(!Number.isSafeInteger(next)||next<0)return stop();
  if(identity!==next){stop();identity=next;get('layer').value='density';}
  const t=detail?.expiresAtMs;
  if(!Number.isSafeInteger(t)||t<=Date.now())return stop();
  expiry=t;
  clearTimeout(timer);
  timer=setTimeout(stop,Math.min(t-Date.now(),2147483647));
  get('reload').disabled=false;
  load();
});
window.addEventListener('pagehide',stop);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)active();});
window.addEventListener('pageshow',()=>{
  if(local){get('reload').disabled=false;load();}
  else{stop();window.dispatchEvent(new Event('cortex:p19-ready'));}
});
