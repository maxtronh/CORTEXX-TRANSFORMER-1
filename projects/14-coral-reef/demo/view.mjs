import {read} from './contract.mjs';
let d;
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg";
const num=v=>v===null?"—":v.toFixed(1);
function render(){
  if(!d)return;
  const az=get("az").valueAsNumber*Math.PI/180;
  const site=d.entries.find(s=>s.id===get("site").value),plot=get("plot");
  function project(x,y,depth){
    x-=1.5;y-=.25;
    const u=x*Math.cos(az)-y*Math.sin(az),v=x*Math.sin(az)+y*Math.cos(az);
    const scale=92*11/(11+v);
    return [390+u*scale,130+(v*.46+depth/13)*scale,v];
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
     shape("circle",{cx,cy,"data-id":s.id,r:11,fill,stroke:s.id===site.id?"#fff":"#172b3c","stroke-width":"2"});
     shape("text",{x:cx+14,y:cy+3,fill:"#f0f8ff","font-size":"12"},s.id);
  }
  const summary=site.cumulativeExcess===null?"7-day total withheld":"7-day excess "+num(site.cumulativeExcess)+" °C·days";
  get("summary").textContent="Synthetic "+d.endDate+" / "+site.name+" · "+site.validDays+"/7 valid days · "+summary+" · baseline "+num(site.baseline)+" °C";
  get("rows").replaceChildren(...site.daily.map(row=>{
    const tr=document.createElement("tr");for(const v of [row.utcDate,num(row.sst),num(row.excess),row.qa]){
      const td=document.createElement("td");td.textContent=v;tr.append(td);
    }return tr;
  }));
}
get("control").addEventListener("submit",e=>e.preventDefault());
const local=document.documentElement.dataset.preview==='yes';
const end=get('window'),site=get('site');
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
  end.replaceChildren();site.replaceChildren();
  get('reload').disabled=true;
}
function active(){
  if(local||Date.now()<expiry)return true;
  stop();return false;
}
async function load(){
  if(!active())return;
  clear('Loading synthetic week...');
  const rev=revision;
  pending=new AbortController();
  const {signal}=pending;
  const timeout=setTimeout(()=>{if(rev===revision)clear('Timed out.');},12000);
  async function request(id){
    const suffix=id?'?end='+encodeURIComponent(id):'';
    const res=await fetch('/api/p14-reef'+suffix,
      {signal,cache:'no-store',mode:'same-origin',redirect:'error'});
    if(rev!==revision)throw Error();
    if(!local&&[401,403].includes(res.status))stop();
    return read(res,id);
  }
  try{
    if(!end.length){
      const catalog=await request(null);
      if(rev!==revision||!active())return;
      for(const id of catalog.windows)end.add(new Option(id,id));
    }
    const result=await request(end.value);
    if(rev!==revision||!active())return;
    d=result;
    if(!site.length)for(const s of d.entries)site.add(new Option(s.name,s.id));
    render();
  }catch{
    if(rev===revision)clear('Window unavailable or invalid.');
  }finally{clearTimeout(timeout);}
}
end.onchange=get('reload').onclick=load;
get('az').oninput=site.oninput=render;
let identity;
window.addEventListener('cortex:session',({detail})=>{
  if(local)return;
  const next=detail?.identityVersion;
  if(next===undefined||next!==identity)stop();
  identity=next;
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
  else{stop();window.dispatchEvent(new Event('cortex:p14-ready'));}
});
