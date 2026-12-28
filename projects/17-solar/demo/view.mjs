import {read} from './contract.mjs';
import {topColor} from './display.mjs';
let d;
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg";
const fmt=v=>v===null?"—":v.toFixed(2);
const mean=v=>v===null?'Withheld':v.toFixed(6);
function render(){
 if(!d)return;
 const a=get("angle").valueAsNumber*Math.PI/180,g=get("plot"),faces=[];
 function point(x,y,z){
   const u=x*Math.cos(a)-y*Math.sin(a),v=x*Math.sin(a)+y*Math.cos(a),depth=.76*v+.63*z,scale=83*13/(13+depth);
   return [405+u*scale,224+(.58*v-.83*z)*scale,depth];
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
   face(top,topColor(s.commonDayMean));
 }
 for(const f of faces.sort((a,b)=>b.depth-a.depth))polygon(f.points,f.fill,"#43536a");
 for(const s of d.results){
   const [x,y]=point(s.x,s.y,(s.commonDayMean??0)/4);
   const label=document.createElementNS(ns,"text");label.setAttribute("x",x);label.setAttribute("y",y-14);
   label.setAttribute("text-anchor","middle");label.setAttribute("fill","white");label.textContent=s.name;g.append(label);
 }
 get("status").textContent="Synthetic "+d.id+" / "+d.commonDates.length+"/"+d.localDates.length+" common days · "+d.dayStandard+" / "+(d.commonDates.join(", ")||"none")+
   (d.comparable?" · comparable means shown":" · comparable means withheld");
 const head=document.createElement("tr");
 for(const v of ["Site",...d.localDates,"Observed days","Available mean","Common-day mean"]){
   const th=document.createElement("th");th.scope="col";th.textContent=v;head.append(th);
 }
 get("head").replaceChildren(head);
 get("rows").replaceChildren(...d.results.map(s=>{
   const tr=document.createElement("tr");
   for(const v of [s.name,...s.observations.map(o=>fmt(o.ghi)),s.observedDays,mean(s.availableDayMean),mean(s.commonDayMean)]){
     const td=document.createElement("td");td.textContent=v;tr.append(td);
   }return tr;
 }));
}
get("controls").addEventListener("submit",e=>e.preventDefault());
const local=document.documentElement.dataset.preview==='yes';
const picker=get('window');
let revision=0,pending,timer,expiry=0;
function clear(message){
  revision++;
  pending?.abort();
  d=null;
  for(const id of ['plot','head','rows'])get(id).replaceChildren();
  get('status').textContent=message;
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
  clear('Loading synthetic irradiation...');
  const rev=revision;
  pending=new AbortController();
  const {signal}=pending;
  const timeout=setTimeout(()=>{if(rev===revision)clear('Timed out.');},12000);
  async function request(id){
    const suffix=id?'?window='+encodeURIComponent(id):'';
    const res=await fetch('/api/p17-solar'+suffix,
      {signal,cache:'no-store',mode:'same-origin',redirect:'error'});
    if(rev!==revision)throw Error();
    if(!local&&[401,403].includes(res.status))stop();
    return read(res,id);
  }
  try{
    if(!picker.length){
      const catalog=await request(null);
      if(rev!==revision||!active())return;
      for(const id of catalog.windows)picker.add(new Option(id,id));
    }
    const result=await request(picker.value);
    if(rev!==revision||!active())return;
    d=result;
    render();
  }catch{
    if(rev===revision)clear('Window unavailable or invalid.');
  }finally{clearTimeout(timeout);}
}
picker.onchange=get('reload').onclick=load;
get('angle').oninput=render;
let identity;
window.addEventListener('cortex:session',({detail})=>{
  if(local)return;
  const next=detail?.identityVersion;
  if(!Number.isSafeInteger(next)||next<0)return stop();
  if(identity!==next){stop();identity=next;}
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
  else{stop();window.dispatchEvent(new Event('cortex:p17-ready'));}
});
