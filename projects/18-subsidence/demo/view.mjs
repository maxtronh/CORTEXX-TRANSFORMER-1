import {read} from './contract.mjs';
let data;
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg";
function render(){
 if(!data)return;
 const g=get("plot"),a=get("angle").valueAsNumber*Math.PI/180;
 const selected=data.observations.find(p=>p.id===get("site").value);
 function point(x,y,z){
  const u=x*Math.cos(a)-y*Math.sin(a),v=x*Math.sin(a)+y*Math.cos(a),depth=.76*v+.65*z;
  const scale=76*13/(13+depth);return [390+u*scale,205+(.55*v-.83*z)*scale,depth];
 }
 g.replaceChildren();
 function add(tag,attrs,text){const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
   if(text)el.textContent=text;g.append(el);}
 add("polygon",{points:[[-2.2,-1.35],[2.2,-1.35],[2.2,1.6],[-2.2,1.6]].map(([x,y])=>point(x,y,0).slice(0,2).join(",")).join(" "),fill:"#344c62",stroke:"#72899c"});
 for(const p of [...data.observations].sort((a,b)=>point(b.x,b.y,0)[2]-point(a.x,a.y,0)[2])){
   const [x1,y1]=point(p.x,p.y,0),[cx,cy]=point(p.x,p.y,(p.relativeMm??0)/8);
   const fill=p.relativeMm===null?"#a0a3ad":p.relativeMm<0?"#8dd3ff":p.relativeMm>0?"#ffb794":"#8ae4c1";
   add("line",{x1,y1,x2:cx,y2:cy,stroke:fill,"stroke-width":3});
   add("circle",{cx,cy,"data-id":p.id,r:9,fill,stroke:p.id===selected.id?"white":"#192a39","stroke-width":2});
   add("text",{x:cx+12,y:cy+4,fill:"white","font-size":13},p.id);
 }
 get("status").textContent="Synthetic "+data.track+" · "+data.date+" · epoch "+data.epoch+
   (data.referenceMm===null?" · reference failed, relative values withheld":" · referenced to "+data.referenceId);
 get("caption").textContent=selected.id+" history on "+data.track+" track";
 get("rows").replaceChildren(...selected.history.map(row=>{
   const tr=document.createElement("tr");if(row.date===data.date)tr.setAttribute("aria-current","date");for(const v of [row.date,row.original,row.coherence.toFixed(2),row.relativeMm??"—",row.reason??"valid fixture"]){
     const td=document.createElement("td");td.textContent=v;tr.append(td);
   }return tr;
 }));
}
get("controls").addEventListener("submit",e=>e.preventDefault());
const local=document.documentElement.dataset.preview==='yes';
const a=get('track'),b=get('date'),site=get('site');
let revision=0,pending,timer,expiry=0;
function clear(message){
  revision++;
  pending?.abort();
  data=null;
  for(const id of ['plot','caption','rows'])get(id).replaceChildren();
  get('status').textContent=message;
}
function stop(){
  clearTimeout(timer);
  expiry=0;
  clear('Application sign-in required.');
  site.replaceChildren();a.replaceChildren();b.replaceChildren();
  get('reload').disabled=true;
}
function active(){
  if(local||Date.now()<expiry)return true;
  stop();return false;
}
async function load(){
  if(!active())return;
  clear('Loading synthetic LOS history...');
  const rev=revision;
  pending=new AbortController();
  const {signal}=pending;
  const timeout=setTimeout(()=>{if(rev===revision)clear('Timed out.');},12000);
  async function request(pair){
    const suffix=pair?'?'+new URLSearchParams({track:pair[0],date:pair[1]}):'';
    const res=await fetch('/api/p18-subsidence'+suffix,
      {signal,cache:'no-store',mode:'same-origin',redirect:'error'});
    if(rev!==revision)throw Error();
    if(!local&&[401,403].includes(res.status))stop();
    return read(res,pair);
  }
  try{
    if(!a.length){
      const {tracks,dates}=await request(null);
      if(rev!==revision||!active())return;
      for(const id of tracks)a.add(new Option(id,id));
      for(const date of dates)b.add(new Option(date,date));
      b.value=dates.at(-1);
    }
    const result=await request([a.value,b.value]);
    if(rev!==revision||!active())return;
    data=result;
    if(!site.length){
      for(const {id} of data.observations)site.add(new Option(id,id));
      site.value='P1';
    }
    render();
  }catch{
    if(rev===revision)clear('History unavailable or invalid.');
  }finally{clearTimeout(timeout);}
}
a.onchange=b.onchange=get('reload').onclick=load;
get('angle').oninput=site.oninput=render;
let identity;
window.addEventListener('cortex:session',({detail})=>{
  if(local)return;
  const next=detail?.identityVersion;
  if(!Number.isSafeInteger(next)||next<0)return stop();
  if(next!==identity){
    stop();
    identity=next;
  }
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
  else{stop();window.dispatchEvent(new Event('cortex:p18-ready'));}
});
