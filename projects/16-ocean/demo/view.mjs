import {read} from './contract.mjs';
let d;
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg";
const rad=d=>d*Math.PI/180;
function render(){
 if(!d)return;
 const yaw=get("angle").valueAsNumber,g=get("plot"),onlyCommon=get("common").checked;
 function point(lon,lat,cm){
   const a=rad(lon-85+yaw),b=rad(lat),r=540+cm*2.8;
   const x=r*Math.cos(b)*Math.sin(a),y=r*Math.sin(b),z=r*Math.cos(b)*Math.cos(a);
   // Lift/tilt the curved mesh toward the viewer. Units are display units, not a globe scale.
   const tilt=rad(22),up=y*Math.cos(tilt)+z*Math.sin(tilt),depth=z*Math.cos(tilt)-y*Math.sin(tilt);
   const scale=.72*1600/(2100-depth);
   return [380+x*scale,195-up*scale,depth];
 }
 const polygons=d.map.map(c=>{
   const cm=onlyCommon&&!c.inCommonSupport?null:c.cm,h=d.cellSizeDeg/2-.15;
   const coords=[[c.lon-h,c.lat-h],[c.lon+h,c.lat-h],[c.lon+h,c.lat+h],[c.lon-h,c.lat+h]].map(([lon,lat])=>point(lon,lat,cm??0));
   const state=c.cm===null?"masked":cm===null?"excluded":cm===0?"zero":cm<0?"negative":"positive";
   let fill=state==="masked"?"#596373":"#abb6c4";
   if(cm!==null)fill=cm===0?"#ffffff":cm<0?"hsl(207 77% "+(62-Math.min(Math.abs(cm),12))+"%)":"hsl(19 82% "+(72-Math.min(cm,12))+"%)";
   const polygon=document.createElementNS(ns,"polygon");
   polygon.dataset.id=c.id;polygon.dataset.state=state;
   polygon.setAttribute("points",coords.map(p=>p.slice(0,2).join(",")).join(" "));
   polygon.setAttribute("fill",fill);polygon.setAttribute("stroke","#354e68");
   const tip=document.createElementNS(ns,"title");tip.textContent=c.lat+"°, "+c.lon+"°: "+(cm===null?state:cm+" cm");polygon.append(tip);
   return {polygon,depth:coords.reduce((sum,p)=>sum+p[2],0)/4};
 });
 g.replaceChildren(...polygons.sort((a,b)=>a.depth-b.depth).map(item=>item.polygon));
 get("coverage").textContent="Synthetic "+d.region+" / "+d.date+" / "+d.commonCells+"/"+d.totalCells+" cells valid on every date · "+(d.coverage*100).toFixed(4)+"% of selected area";
 get("series").replaceChildren(...d.series.map(row=>{
   const tr=document.createElement("tr");
   for(const v of [row.date,row.validCells,row.meanCm===null?"Withheld":(row.meanCm>0?"+":"")+row.meanCm.toFixed(6)]){
     const td=document.createElement("td");td.textContent=v;tr.append(td);
   }return tr;
 }));
}
get("control").addEventListener("submit",e=>e.preventDefault());
const local=document.documentElement.dataset.preview==='yes';
const a=get('region'),b=get('date');
let revision=0,pending,timer,expiry=0;
function clear(message){
  revision++;
  pending?.abort();
  d=null;
  for(const id of ['plot','series'])get(id).replaceChildren();
  get('coverage').textContent=message;
}
function stop(){
  clearTimeout(timer);
  expiry=0;
  clear('Application sign-in required.');
  a.value="all";b.replaceChildren();
  get('reload').disabled=true;
}
function active(){
  if(local||Date.now()<expiry)return true;
  stop();return false;
}
async function load(){
  if(!active())return;
  clear('Loading synthetic grid...');
  const rev=revision;
  pending=new AbortController();
  const {signal}=pending;
  const timeout=setTimeout(()=>{if(rev===revision)clear('Timed out.');},12000);
  async function request(pair){
    const suffix=pair?'?'+new URLSearchParams({region:pair[0],date:pair[1]}):'';
    const res=await fetch('/api/p16-ocean'+suffix,
      {signal,cache:'no-store',mode:'same-origin',redirect:'error'});
    if(rev!==revision)throw Error();
    if(!local&&[401,403].includes(res.status))stop();
    return read(res,pair);
  }
  try{
    if(!b.length){
      const {dates}=await request(null);
      if(rev!==revision||!active())return;
      for(const date of dates)b.add(new Option(date,date));
    }
    const result=await request([a.value,b.value]);
    if(rev!==revision||!active())return;
    d=result;
    render();
  }catch{
    if(rev===revision)clear('Grid unavailable or invalid.');
  }finally{clearTimeout(timeout);}
}
a.onchange=b.onchange=get('reload').onclick=load;
get('angle').oninput=get('common').oninput=render;
let identity;
window.addEventListener('cortex:session',({detail})=>{
  if(local)return;
  const next=detail?.identityVersion;
  if(!Number.isSafeInteger(next)||next<0)return stop();
  if(next!==identity){
    stop();
    identity=next;
    get('common').checked=false;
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
  else{stop();window.dispatchEvent(new Event('cortex:p16-ready'));}
});
