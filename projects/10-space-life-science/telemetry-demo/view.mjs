import {read} from './contract.mjs';
const get=(id)=>document.getElementById(id), ns="http://www.w3.org/2000/svg";
let data;
function render(){
  if(!data)return;
  const rack=get("rack"), rows=get("rows");
  rack.replaceChildren();rows.replaceChildren();get("window").textContent="";
  if(!data){get("summary").textContent="Pick two different runs.";return;}
  const angle=get("angle").valueAsNumber*Math.PI/180;
  function project(x,y,z){
    x-=1;y-=.5;
    const u=x*Math.cos(angle)-y*Math.sin(angle),v=x*Math.sin(angle)+y*Math.cos(angle);
    return [380+u*145,238+v*56-z*125,v];
  }
  function shape(tag,attrs,label){
    const el=document.createElementNS(ns,tag);
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
    if(label)el.textContent=label;
    rack.append(el);
  }
  function polygon(points,fill){
    shape("polygon",{points:points.map(p=>p.slice(0,2).join(",")).join(" "),fill,stroke:"#7890a8","stroke-width":1});
  }
  for(const z of [0,1])polygon([[-.45,-.42],[2.45,-.42],[2.45,1.42],[-.45,1.42]]
    .map(([x,y])=>project(x,y,z)),"#263e56");
  const delta=(value)=>value===null?"—":((value>0 && Math.abs(value)>=.005)?"+":"")+((Math.abs(value)<.005?0:value).toFixed(2));
  const raw=(r)=>r.raw===null?"Missing":r.raw.toFixed(2)+(r.unit==="K"?" K":" °C")+" ("+r.status+")";
  const sorted=[...data.channels].sort((a,b)=>project(b.x,b.y,b.z)[2]-project(a.x,a.y,a.z)[2]);
  for(const c of sorted){
    const [x,y]=project(c.x,c.y,c.z);
    const d=c.deltaC;
    const fill=d===null?"#9698a2":d>=.005?"#ffc082":d<=-.005?"#90cbff":"#8beed6";
    shape("ellipse",{"data-id":c.id,cx:x,cy:y,rx:24,ry:13,fill,stroke:"#122133","stroke-width":2});
    shape("text",{x,y:y+4,"text-anchor":"middle",fill:"#101723","font-size":12},c.id);
  }
  for(const c of data.channels){
    const tr=document.createElement("tr");
    for(const v of [c.id,raw(c.left),raw(c.right),delta(c.deltaC)]){
      const td=document.createElement("td"); td.textContent=v;tr.append(td);
    }
    rows.append(tr);
  }
  get("summary").textContent="Synthetic "+data.first+" to "+data.second+" / "+data.pairCount+"/"+data.totalChannels+" paired channels · mean change "+
    (data.pairedMeanDeltaC===null?"unavailable":delta(data.pairedMeanDeltaC)+" °C");
  get("window").textContent="First run starts "+data.firstStartUtc+" · second run starts "+data.secondStartUtc;
}
get("controls").addEventListener("submit",e=>e.preventDefault());
const local=document.documentElement.dataset.preview==='yes';
const a=get('a'),b=get('b');
let revision=0,pending,timer,expiry=0;
function clear(message){
  revision++;
  pending?.abort();
  data=null;
  for(const id of ['rack','window','rows'])get(id).replaceChildren();
  get('summary').textContent=message;
}
function stop(){
  clearTimeout(timer);
  expiry=0;
  clear('Application sign-in required.');
  a.replaceChildren();b.replaceChildren();
  get('reload').disabled=true;
}
function active(){
  if(local||Date.now()<expiry)return true;
  stop();return false;
}
async function load(){
  if(!active())return;
  clear('Loading synthetic telemetry...');
  const rev=revision;
  pending=new AbortController();
  const {signal}=pending;
  const timeout=setTimeout(()=>{if(rev===revision)clear('Timed out.');},12000);
  async function request(pair){
    const suffix=pair?'?'+new URLSearchParams({first:pair[0],second:pair[1]}):'';
    const res=await fetch('/api/p10-space-telemetry'+suffix,
      {signal,cache:'no-store',mode:'same-origin',redirect:'error'});
    if(rev!==revision)throw Error();
    if(!local&&[401,403].includes(res.status))stop();
    return read(res,pair);
  }
  try{
    if(!a.length){
      const {runs}=await request(null);
      if(rev!==revision||!active())return;
      for(const el of [a,b])for(const {run} of runs)el.add(new Option(run,run));
      b.value='B';
    }
    if(a.value===b.value)return clear('Pick two different runs.');
    const result=await request([a.value,b.value]);
    if(rev!==revision||!active())return;
    data=result;
    render();
  }catch{
    if(rev===revision)clear('Telemetry unavailable or invalid.');
  }finally{clearTimeout(timeout);}
}
a.onchange=b.onchange=get('reload').onclick=load;
get('angle').oninput=render;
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
  else{stop();window.dispatchEvent(new Event('cortex:p10-ready'));}
});
