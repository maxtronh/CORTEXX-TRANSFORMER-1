import {orbitPoint} from "./geometry.mjs";
import {read} from "./contract.mjs";
const get = (id) => document.getElementById(id);
const plot = get("plot");
const selector = get("object");
const svg = "http://www.w3.org/2000/svg";
let orbit;
const radians = (deg) => deg * Math.PI / 180;
const ring = Array.from({ length: 121 }, (_, i) => {
  const t = radians(i * 3);
  return [Math.cos(t), Math.sin(t), 0];
});
function append(tag, attrs, title) {
  const el = document.createElementNS(svg,tag);
  for (const [key,value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  if (title) {
    const e = document.createElementNS(svg,"title");
    e.textContent = title;
    el.append(e);
  }
  plot.append(el);
}
function render() {

  if (!orbit) return;
  const az = radians(get("azimuth").valueAsNumber);
  const alt = radians(get("elevation").valueAsNumber);
  function project([x,y,z]) {
    const u = x * Math.cos(az) - y * Math.sin(az);
    const v = x * Math.sin(az) + y * Math.cos(az);
    return [420 + u * 75, 230 - (v * Math.sin(alt) + z * Math.cos(alt)) * 75];
  }
  function line(points, color, width, dash = "") {
    append("polyline", { points: points.map((p) => project(p).join(",")).join(" "), fill: "none",
      stroke: color, "stroke-width": width, "stroke-dasharray": dash });
  }
  function dot(p, color, radius, label) {
    const [cx,cy] = project(p);
    append("circle", { cx,cy,r:radius,fill:color,stroke:"#101b2b","stroke-width":"1" },label);
  }
  const angle = get("anomaly").valueAsNumber;
  plot.replaceChildren();
  line([[-3,0,0],[3,0,0]], "#546f88", 1);
  line([[0,-3,0],[0,3,0]], "#546f88", 1);
  line(ring, "#a1bccd", 1.3, "5 5");
  line(orbit.trace, "#5ae8d3", 2.4);
  dot([0,0,0], "#ffd377", 6, "Sun, focus of the synthetic orbit");
  if (orbit.ascendingNode) dot(orbit.ascendingNode, "#d6aaff", 5, "Ascending crossing");
  if (orbit.descendingNode) dot(orbit.descendingNode, "#d6aaff", 5, "Descending crossing");
  const p = orbitPoint(orbit.elements, angle);
  line([[p[0],p[1],0],p],"#ccd9e3",1,"4 5");
  dot(p, "#ffffff", 5, "Geometric sample, not position at a date");
  const pairs = [["Orbit",orbit.elements.id],["Perihelion",orbit.perihelionAu.toFixed(2)+" AU"],
    ["Aphelion",orbit.aphelionAu.toFixed(2)+" AU"],["Inclination",orbit.inclinationDeg+"°"],
    ["Sample angle",angle+"°"],["Sample distance",Math.hypot(...p).toFixed(2)+" AU"],
    ["Plane crossings",orbit.ascendingNode ? "2" : "Coplanar; none discrete"]];
  get("facts").replaceChildren(...pairs.map(([label,value]) => {
    const group = document.createElement("tr");
    const dt = document.createElement("th");
    const dd = document.createElement("td");
    dt.textContent = label; dd.textContent = value;
    group.append(dt,dd);
    return group;
  }));
}
get("controls").addEventListener("submit", (e) => e.preventDefault());
const preview=document.documentElement.dataset.local==='sample';
const status=get('status');
let epoch=0, controller, timer, until=0;
function clear(message){
  epoch++;
  controller?.abort();
  orbit=null;
  plot.replaceChildren();
  get('facts').replaceChildren();
  status.textContent=message;
}
function stop(){
  clearTimeout(timer);
  until=0;
  clear('Application sign-in required.');
  selector.replaceChildren();
  get('reload').disabled=true;
}
function active(){
  if(preview||Date.now()<until)return true;
  stop();
  return false;
}
async function load(){
  if(!active())return;
  clear('Loading sample...');
  const revision=epoch;
  controller=new AbortController();
  const {signal}=controller;
  const timeout=setTimeout(()=>{
    if(revision===epoch)clear('Request timed out.');
  },12000);
  async function request(id){
    const url='/api/p07-neo?mode=sample'+(id?'&orbit='+encodeURIComponent(id):'');
    const res=await fetch(url,{signal,cache:'no-store',redirect:'error',mode:'same-origin'});
    if(revision!==epoch)throw Error();
    if(!preview&&[401,403].includes(res.status))stop();
    return read(res,id);
  }
  try{
    if(!selector.length){
      const list=await request(null);
      if(revision!==epoch||!active())return;
      for(const o of list.available)selector.add(new Option(o.label,o.id));
    }
    const id=selector.value;
    const result=await request(id);
    if(revision!==epoch||!active()||id!==selector.value)return;
    orbit=result;
    status.textContent=(preview?'Local':'Hosted')+' sample / '+orbit.elements.label;
    render();
  }catch{
    if(revision===epoch)clear('Sample unavailable or invalid.');
  }finally{clearTimeout(timeout);}
}
selector.onchange=load;
get('reload').onclick=load;
for(const id of ['azimuth','elevation','anomaly'])get(id).oninput=render;
window.addEventListener('cortex:session',({detail})=>{
  if(preview)return;
  const expiry=detail?.expiresAtMs;
  if(!Number.isSafeInteger(expiry)||expiry<=Date.now())return stop();
  clearTimeout(timer);
  until=expiry;
  timer=setTimeout(stop,Math.min(2147483647,expiry-Date.now()));
  get('reload').disabled=false;
  load();
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)active();});
window.addEventListener('pagehide',stop);
function boot(){
  if(preview)load();
  else{stop();window.dispatchEvent(new Event('cortex:p07-ready'));}
}
window.addEventListener('pageshow',e=>{if(e.persisted)boot();});
boot();
