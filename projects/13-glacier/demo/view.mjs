import {read} from './contract.mjs';
let d;
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg";
const num=v=>v===null?"—":(Math.abs(v)<.005?0:v).toFixed(2);
function render(){
 if(!d)return;
 const a=get("angle").valueAsNumber*Math.PI/180,b=get("pitch").valueAsNumber*Math.PI/180;
 function project(x,y,z){
   x=(x-380)/100;y=(y-144)/100;z=(z-55)/32;
   const u=x*Math.cos(a)-y*Math.sin(a),v=x*Math.sin(a)+y*Math.cos(a);
   const depth=v*Math.cos(b)+z*Math.sin(b),scale=43*17/(17+depth);
   return [410+u*scale,194+(v*Math.sin(b)-z*Math.cos(b))*scale,depth];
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
   const fill=r.rawDelta===null?"none":r.kind==="rock"?"#ffce83":r.correctedM===null?"#a4a8b5":r.correctedM<-.005?"#8cc9fe":r.correctedM>.005?"#ff9d7a":"#7de5c1";
   shape("circle",{cx,cy,r:8,fill,"data-name":r.name,stroke:r.rawDelta===null?"white":"#112132","stroke-width":2});
   shape("text",{x:cx+10,y:cy+4,fill:"#f5faff","font-size":12},r.name);
 }
 get("summary").textContent="Synthetic "+d.id+" / "+d.start+" → "+d.end+" · "+d.controlCount+" usable controls · "+
   (d.offsetM===null?"corrected changes withheld":"median offset "+num(d.offsetM)+" m; subtracted from repeat change");
 get("rows").replaceChildren(...d.observations.map(r=>{
   const tr=document.createElement("tr");
   for(const v of [r.name,num(r.earlierM),num(r.laterM),num(r.rawDelta),num(r.correctedM),num(r.sigmaM===null?null:1.96*r.sigmaM),r.interpretation]){
     const td=document.createElement("td");td.textContent=v;tr.append(td);
   }return tr;
 }));
}
get("controls").addEventListener("submit",e=>e.preventDefault());
const local=document.documentElement.dataset.preview==='yes';
const pair=get('pair');
let revision=0,pending,timer,expiry=0;
function clear(message){
  revision++;
  pending?.abort();
  d=null;
  for(const id of ['plot','rows'])get(id).replaceChildren();
  get('summary').textContent=message;
}
function stop(){
  clearTimeout(timer);
  expiry=0;
  clear('Application sign-in required.');
  pair.replaceChildren();
  get('reload').disabled=true;
}
function active(){
  if(local||Date.now()<expiry)return true;
  stop();return false;
}
async function load(){
  if(!active())return;
  clear('Loading synthetic pair...');
  const rev=revision;
  pending=new AbortController();
  const {signal}=pending;
  const timeout=setTimeout(()=>{if(rev===revision)clear('Timed out.');},12000);
  async function request(id){
    const suffix=id?'?pair='+encodeURIComponent(id):'';
    const res=await fetch('/api/p13-glacier'+suffix,
      {signal,cache:'no-store',mode:'same-origin',redirect:'error'});
    if(rev!==revision)throw Error();
    if(!local&&[401,403].includes(res.status))stop();
    return read(res,id);
  }
  try{
    if(!pair.length){
      const catalog=await request(null);
      if(rev!==revision||!active())return;

      for(const id of catalog.pairs)pair.add(new Option(id,id));
    }
    const result=await request(pair.value);
    if(rev!==revision||!active())return;
    d=result;
    render();
  }catch{
    if(rev===revision)clear('Pair unavailable or invalid.');
  }finally{clearTimeout(timeout);}
}
pair.onchange=get('reload').onclick=load;
get('angle').oninput=get('pitch').oninput=render;
window.addEventListener('cortex:session',({detail})=>{
  if(local)return;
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
  else{stop();window.dispatchEvent(new Event('cortex:p13-ready'));}
});
