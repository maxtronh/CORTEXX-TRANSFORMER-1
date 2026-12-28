import {read} from './contract.mjs';
const get = (id) => document.getElementById(id);
const ns = "http://www.w3.org/2000/svg";
let result;
const colors = { water:"#62c5f3",not_water:"#526b60",unknown:"#776f91",
  gain:"#76eac3",loss:"#ffae79",stable_water:"#62c5f3",stable_dry:"#526b60",excluded:"#776f91" };
function km2(m2) { return (m2 / 1e6).toFixed(2) + " km²"; }
function grid(result, layer) {
  const g = get("grid");
  const turn = get("turn").valueAsNumber * Math.PI/180;
  const pitch = get("pitch").valueAsNumber * Math.PI/180;
  function p(x,y,z=0) {
    x -= (result.width-1)/2; y -= (result.height-1)/2;
    const h = x*Math.cos(turn)-y*Math.sin(turn);
    const d = x*Math.sin(turn)+y*Math.cos(turn);
    const far = d*Math.cos(pitch)+z*Math.sin(pitch);
    const scale = 32 * 14/(14+far);
    return [400+h*scale, 200+(d*Math.sin(pitch)-z*Math.cos(pitch))*scale, far];
  }
  const data = layer === "change" ? result.transitions : result[layer].cells;
  function poly(points,fill,title) {
    const el = document.createElementNS(ns,"polygon");
    el.setAttribute("points", points.map((v) => v.slice(0,2).join(",")).join(" "));
    el.setAttribute("fill",fill); el.setAttribute("stroke","#1b2e40");
    if (title) {
      const t = document.createElementNS(ns,"title"); t.textContent = title; el.append(t);
    }
    g.append(el);
  }
  g.replaceChildren();
  const slab = [[-.52,-.52],[result.width-.48,-.52],[result.width-.48,result.height-.48],[-.52,result.height-.48]];
  poly(slab.map(([x,y]) => p(x,y,-.24)),"#0d1521");
  for (const cell of [...data].sort((a,b)=>p(b.x,b.y)[2]-p(a.x,a.y)[2])) {
    const {x,y} = cell;
    const state = cell.state ?? cell.classification;
    poly([p(x-.49,y-.49),p(x+.49,y-.49),p(x+.49,y+.49),p(x-.49,y+.49)],
      colors[state],"Cell "+(x+1)+", "+(y+1)+": "+state.replaceAll("_"," "));
  }
}
function render() {
  if(!result)return;
  const layer = get("layer").value;
  for (const key of ["grid","change","scenes"]) get(key).replaceChildren();
  get("legend").textContent = "";
  get("notice").textContent = result ? result.source : "Choose an earlier date that comes before the later date.";
  if (!result) return;
  grid(result,layer);
  get("legend").textContent = layer === "change"
    ? "Mint: water gain · orange: loss · blue: unchanged water · green: unchanged dry · purple: excluded"
    : "Blue: water · green: not water · purple: unknown";
  const c = result.change;
  const values = [["Net change on shared valid coverage",(c.commonFootprintNetM2>0?"+":"")+km2(c.commonFootprintNetM2)],
    ["Gained / lost area",km2(c.gainedM2)+" / "+km2(c.lostM2)],
    ["Shared valid / excluded area",km2(c.commonValidAreaM2)+" / "+km2(c.excludedAreaM2)]];
  for (const [label,value] of values) {
    const term = document.createElement("dt"), def = document.createElement("dd");
    term.textContent=label; def.textContent=value; get("change").append(term,def);
  }
  for (const s of [result.earlier,result.later]) {
    const tr=document.createElement("tr");
    for (const value of [s.date,s.quality.validCells+" / "+s.quality.totalCells,
      km2(s.classifiedWaterM2),s.possibleWaterM2.map(km2).join(" to ")]) {
      const td=document.createElement("td"); td.textContent=value; tr.append(td);
    }
    get("scenes").append(tr);
  }
}
get("controls").addEventListener("submit",(e)=>e.preventDefault());
const local=document.documentElement.dataset.preview==='yes';
const a=get('earlier'),b=get('later');
let rev=0, pending, timer, expiry=0;
function clear(message){
  rev++;
  pending?.abort();
  result=null;
  for(const id of ['grid','change','scenes','legend'])get(id).replaceChildren();
  get('notice').textContent=message;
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
  clear('Loading synthetic grid...');
  const id=rev;
  pending=new AbortController();
  const {signal}=pending;
  const timeout=setTimeout(()=>{if(id===rev)clear('Timed out.');},12000);
  async function request(pair){
    const suffix=pair?'?'+new URLSearchParams({earlier:pair[0],later:pair[1]}):'';
    const res=await fetch('/api/p08-water'+suffix,{signal,cache:'no-store',mode:'same-origin',redirect:'error'});
    if(id!==rev)throw Error();
    if(!local&&[401,403].includes(res.status))stop();
    return read(res,pair);
  }
  try{
    if(!a.length){
      const {dates}=await request(null);
      if(id!==rev||!active())return;
      for(const el of [a,b])for(const d of dates)el.add(new Option(d,d));
      b.selectedIndex=dates.length-1;
    }
    if(a.value>=b.value)return clear('Choose two dates in increasing order.');
    const data=await request([a.value,b.value]);
    if(id!==rev||!active())return;
    result=data;
    render();
  }catch{
    if(id===rev)clear('Grid unavailable or invalid.');
  }finally{clearTimeout(timeout);}
}
a.onchange=b.onchange=get('reload').onclick=load;
for(const key of ['turn','pitch','layer'])get(key).oninput=render;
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
  else{stop();window.dispatchEvent(new Event('cortex:p08-ready'));}
});
