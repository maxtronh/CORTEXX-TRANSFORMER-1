import {readBounded,validate} from './contract.mjs';
const get=id=>document.getElementById(id);
const picker=get('date'),mode=get('mode'),reload=get('reload');
const preview=document.documentElement.dataset.preview==='synthetic';
get('connection').textContent=preview?'P06 · Local synthetic preview':'P06 · Application session required';
let data,pending,revision=0,deadline=0,expiry;
const ns = "http://www.w3.org/2000/svg";
const svg = get("scene");
function shape(tag, attrs, label) {
  const el = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (label) { const title = document.createElementNS(ns, "title"); title.textContent = label; el.append(title); }
  svg.append(el);
}
function render() {
  if(!data)return;
  const layer = get("layer").value;
  const metric = data.metrics[layer];
  const turn = get("bearing").valueAsNumber * Math.PI / 180;
  const pitch = get("pitch").valueAsNumber * Math.PI / 180;
  function point(x, y, z = 0) {
    const horizontal = x * Math.cos(turn) - y * Math.sin(turn);
    const depth = x * Math.sin(turn) + y * Math.cos(turn);
    const far = depth * Math.cos(pitch) + z * Math.sin(pitch);
    const lift = depth * Math.sin(pitch) - z * Math.cos(pitch);
    const perspective = 9 / (9 + far);
    return [395 + horizontal * 91 * perspective, 238 + lift * 78 * perspective, far];
  }
  function pos(item) {
    return [(item.lon - data.scene.center[0]) / data.scene.cellSizeDeg,
      (data.scene.center[1] - item.lat) / data.scene.cellSizeDeg];
  }
  const queued = [];
  function face(coords, fill, stroke, label, attrs={}) {
    const vertices = coords.map((p) => point(...p));
    queued.push({ z: vertices.reduce((sum, p) => sum + p[2], 0) / vertices.length,
      draw: () => shape("polygon", { points: vertices.map((p) => p.slice(0,2).join(",")).join(" "),
        fill, stroke, ...attrs, "stroke-width": 1.4 }, label) });
  }
  function corners(x, y, w, z) { return [[x-w,y-w,z],[x+w,y-w,z],[x+w,y+w,z],[x-w,y+w,z]]; }
  function column(x, y, value, width, label, palette, id) {
    const base = corners(x, y, width, 0);
    const height = value === null ? 0 : 1.6 * value / metric.scale;
    const top = corners(x, y, width, height);
    if (height > 0) for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      face([base[i], base[j], top[j], top[i]], palette[i % 2], "#15283a", label);
    }
    face(top, value === null ? "#3f4e65" : palette[2], "#b4c6d7", label,
      {"data-id":id,"data-value":value??"missing"});
  }
  svg.replaceChildren();
  for (const cell of data.cells) {
    const [x,y] = pos(cell);
    if (layer === "aod") column(x,y,cell.aod,0.43,cell.id + ": " + (cell.aod ?? "screened"),["#337b9a","#205779","#94def4"],cell.id);
    else face(corners(x,y,.48,0),"#263e51","#718da8",cell.id);
  }
  if (layer === "pm25") for (const station of data.monitors) {
    const [x,y] = pos(station);
    column(x,y,station.pm25,0.12,station.id + ": " + (station.pm25 ?? "missing"),["#a56436","#794723","#ffc18c"],station.id);
  }
  queued.sort((a,b) => b.z - a.z).forEach((f) => f.draw());
  get("legend").textContent = metric.name + " · " + metric.unit + " · grey = missing or screened";
}
function tableRow(values){
  const tr=document.createElement('tr');
  values.forEach((value,i)=>{
    const el=document.createElement(i?'td':'th');
    if(!i)el.scope='row';
    el.textContent=value??'—';
    tr.append(el);
  });
  return tr;
}
function show(day){
  data=day;
  const s=data.summary;
  get('summary').textContent='Synthetic · '+data.date+' · '+s.usableCells+'/'+s.totalCells+
    ' fixture cells usable (count only, area coverage unknown) · '+s.reportingMonitors+'/'+s.totalMonitors+
    ' fixture monitors reporting · '+s.matched+' paired.';
  get('cells').replaceChildren(...data.cells.map(c=>tableRow([c.id,c.retrievalUtc,c.aod??'Screened',c.qa])));
  get('pairs').replaceChildren(...data.monitors.map((m,i)=>{
    const pair=data.matches[i];
    return tableRow([m.id,'['+m.startUtc.slice(11,16)+', '+m.endUtc.slice(11,16)+')',
      m.pm25??'Missing',pair.candidateCellId,pair.pairedAod,pair.status]);
  }));
  render();
}
function clear(message){
  revision++;
  pending?.abort();
  pending=data=null;
  for(const id of ['scene','pairs','cells'])get(id).replaceChildren();
  get('summary').textContent=message;
  get('legend').textContent='';
}
function reset(){
  picker.replaceChildren();
  picker.disabled=true;
}
function end(message){
  deadline=0;
  clearTimeout(expiry);
  reload.disabled=true;
  reset();
  clear(message);
}
function active(){
  if(preview||deadline>Date.now())return true;
  end('Application sign-in required.');
  return false;
}
async function update(){
  if(!active())return;
  clear('Loading…');
  const id=revision,controller=pending=new AbortController();
  const current=()=>id===revision&&active();
  const observed=mode.value==='observed';
  const timeout=setTimeout(()=>{if(current())clear('Request timed out. Retry.');},15000);
  async function request(date){
    const q=new URLSearchParams({mode:mode.value});
    if(date)q.set('date',date);
    const r=await fetch('/api/p06-air-quality?'+q,{cache:'no-store',redirect:'error',
      credentials:'same-origin',signal:controller.signal});
    if(!current())return;
    if(r.status===401||r.status===403){end('Application sign-in required.');return;}
    if(!r.ok||observed)throw Error();
    return validate(await readBounded(r),date);
  }
  try{
    if(!picker.value){
      const catalog=await request();
      if(!current())return;
      for(const date of catalog.dates)picker.add(new Option(date,date));
      picker.disabled=false;
    }
    const date=picker.value;
    const result=await request(date);
    if(current()&&picker.value===date)show(result);
  }catch{
    if(current())clear(observed?'Observed data unavailable.':'Data unavailable or invalid. Reload to retry.');
  }finally{
    clearTimeout(timeout);
    if(id===revision)pending=null;
  }
}
function start(until){
  end('Application sign-in required.');
  if(!preview){
    if(!Number.isSafeInteger(until)||until<=Date.now())return;
    deadline=until;
    expiry=setTimeout(()=>end('Session expired.'),Math.min(until-Date.now(),2147483647));
  }
  reload.disabled=false;
  void update();
}
document.querySelector('form').addEventListener('submit',e=>e.preventDefault());
picker.addEventListener('change',update);
mode.addEventListener('change',()=>{reset();void update();});
reload.addEventListener('click',update);
for(const id of ['layer','bearing','pitch'])get(id).addEventListener('input',render);
window.addEventListener('pagehide',()=>end('Session ended.'));
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&deadline)active();});
window.addEventListener('cortex:session',e=>{if(!preview)start(e.detail?.expiresAtMs);});
function boot(){start();window.dispatchEvent(new Event('cortex:p06-ready'));}
window.addEventListener('pageshow',e=>{if(e.persisted)boot();});
boot();
