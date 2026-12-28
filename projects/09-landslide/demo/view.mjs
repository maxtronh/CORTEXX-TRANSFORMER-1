import {read} from './contract.mjs';
const get=id=>document.getElementById(id);
const ns="http://www.w3.org/2000/svg";
let result;
const palettes={both:"#fb9972","slope-only":"#e6c774","rain-only":"#71bee5",neither:"#7aaa92",unassessed:"#8a779a"};
function render(){
  if(!result)return;
  const kind=get("layer").value;
  const turn=get("rotation").valueAsNumber*Math.PI/180, pitch=get("pitch").valueAsNumber*Math.PI/180;
  const selected=get("cell").value;
  const mesh=get("mesh");
  function project(x,y,z){
    x-=3.5;y-=3.5;z=(z-315)/result.spacingM;
    const horizontal=x*Math.cos(turn)-y*Math.sin(turn);
    const depth=x*Math.sin(turn)+y*Math.cos(turn);
    const far=depth*Math.cos(pitch)+z*Math.sin(pitch);
    const scale=36*13/(13+far);
    return [405+horizontal*scale,223+(depth*Math.sin(pitch)-z*Math.cos(pitch))*scale,far];
  }
  function color(tile){
    if(kind==="screen")return palettes[tile.diagnostic];
    const value=kind==="rain"?tile.rainfallMm:tile.slopeDeg;
    if(value===null)return palettes.unassessed;
    const max=kind==="rain"?150:55;
    return "hsl("+(kind==="rain"?202:39)+" 66% "+(27+50*Math.min(1,value/max))+"%)";
  }
  const faces=[];
  for(const tile of result.tiles) {
    if(tile.missingTerrain)continue;
    const {x,y}=tile;
    const points=[[x,y],[x+1,y],[x+1,y+1],[x,y+1]].map(([i,j])=>project(i,j,result.vertices[j][i]));
    for(const vertices of [[points[0],points[1],points[3]],[points[1],points[2],points[3]]])
      faces.push({tile,vertices,z:vertices.reduce((a,p)=>a+p[2],0)/3});
  }
  mesh.replaceChildren();
  for(const {tile,vertices} of faces.sort((a,b)=>b.z-a.z)){
    const el=document.createElementNS(ns,"polygon");
    el.dataset.cell=tile.x+":"+tile.y;
    el.setAttribute("points",vertices.map(p=>p.slice(0,2).join(",")).join(" "));
    el.setAttribute("fill",color(tile));
    el.setAttribute("stroke",tile.x+":"+tile.y===selected?"#fff":"#253949");
    el.setAttribute("stroke-width",tile.x+":"+tile.y===selected?"2":"1");
    const label=document.createElementNS(ns,"title");label.textContent="Cell "+(tile.x+1)+", "+(tile.y+1);
    el.append(label);mesh.append(el);
  }
  get("legend").textContent=kind==="screen"
    ?"Coral: both · gold: slope only · blue: rainfall only · green: neither · purple: missing rainfall"
    :kind==="rain"?"Blue, lighter means larger 72-hour total · purple: missing rainfall"
      :"Gold, lighter means steeper slope";
  get("coverage").textContent=result.source+" / "+result.id+" / "+(result.tiles.length-result.counts.unassessed)+"/"+result.tiles.length+
    " cells assessable by the demo rule · "+result.counts.both+" meet both demo thresholds";
  const tile=result.tiles.find(t=>t.x+":"+t.y===selected);
  const items=[["Slope",tile.slopeDeg===null?"Missing terrain":tile.slopeDeg.toFixed(1)+"°"],
    ["72-hour rainfall",tile.rainfallMm===null?"Missing rainfall":tile.rainfallMm+" mm"],
    ["Demo result",tile.diagnostic.replaceAll("-"," ")]];
  get("facts").replaceChildren(...items.map(([label,value])=>{
    const div=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
    dt.textContent=label;dd.textContent=value;div.append(dt,dd);return div;
  }));
}
get("controls").addEventListener("submit",e=>e.preventDefault());
const local=document.documentElement.dataset.preview==='yes';
const scenario=get('scenario'),cell=get('cell');
let revision=0,pending,timer,expiry=0;
function clear(message){
  revision++;
  pending?.abort();
  result=null;
  for(const id of ['mesh','legend','facts','rows'])get(id).replaceChildren();
  get('coverage').textContent=message;
}
function stop(){
  clearTimeout(timer);
  expiry=0;
  clear('Application sign-in required.');
  scenario.replaceChildren();cell.replaceChildren();
  get('reload').disabled=true;
}
function active(){
  if(local||Date.now()<expiry)return true;
  stop();return false;
}
async function load(){
  if(!active())return;
  clear('Loading synthetic terrain...');
  const rev=revision;
  pending=new AbortController();
  const {signal}=pending;
  const timeout=setTimeout(()=>{if(rev===revision)clear('Timed out.');},12000);
  async function request(id){
    const res=await fetch('/api/p09-landslide'+(id?'?scenario='+encodeURIComponent(id):''),
      {signal,cache:'no-store',mode:'same-origin',redirect:'error'});
    if(rev!==revision)throw Error();
    if(!local&&[401,403].includes(res.status))stop();
    return read(res,id);
  }
  try{
    if(!scenario.length){
      const {cases}=await request(null);
      if(rev!==revision||!active())return;
      for(const id of cases)scenario.add(new Option(id,id));
      scenario.value='wet-demo';
    }
    const data=await request(scenario.value);
    if(rev!==revision||!active())return;
    result=data;
    const populate=!cell.length;
    for(const t of data.tiles){
      const label=(t.x+1)+', '+(t.y+1);
      if(populate)cell.add(new Option(label,t.x+':'+t.y));
      const row=get('rows').insertRow();
      row.dataset.cell=t.x+':'+t.y;
      for(const value of [label,t.missingTerrain?'Missing terrain':t.slopeDeg.toFixed(1),
        t.rainfallMm??'Missing rainfall',t.diagnostic])row.insertCell().textContent=value;
    }
    render();
  }catch{
    if(rev===revision)clear('Terrain unavailable or invalid.');
  }finally{clearTimeout(timeout);}
}
scenario.onchange=get('reload').onclick=load;
for(const key of ['rotation','pitch','layer','cell'])get(key).oninput=render;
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
  else{stop();window.dispatchEvent(new Event('cortex:p09-ready'));}
});
