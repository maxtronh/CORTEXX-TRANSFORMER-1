import {read} from './contract.mjs';
const get=id=>document.getElementById(id);
let d,cfg;
const ns="http://www.w3.org/2000/svg";
function render(){
  if(!d)return;
  const raw=get("layer").value==="raw";
  const angle=get("angle").valueAsNumber*Math.PI/180;
  const selected=Number(get("pixel").value), plot=get("plot");
  function point(x,y,z){
    x-=(cfg.width-1)/2;y-=(cfg.height-1)/2;
    const u=x*Math.cos(angle)-y*Math.sin(angle), v=x*Math.sin(angle)+y*Math.cos(angle);
    const depth=v*.8+z*.6, f=52*15/(15+depth);
    return [400+u*f,204+(v*.59-z*.81)*f,depth];
  }
  const queued=[];
  function face(coords,fill,outline){
    const vertices=coords.map(p=>point(...p));
    queued.push({vertices,fill,outline,depth:vertices.reduce((a,p)=>a+p[2],0)/vertices.length});
  }
  function square(x,y,z){return [[x-.46,y-.46,z],[x+.46,y-.46,z],[x+.46,y+.46,z],[x-.46,y+.46,z]];}
  for(const t of d.tiles){
    const value=raw?t.columnPpb:t.deltaPpb;
    // For visibility raw heights use a fixed display offset, not the per-scene baseline.
    const z=value===null?0:raw?(value-1860)/44:value/40;
    const top=square(t.x,t.y,z), floor=square(t.x,t.y,0);
    const fill=value===null?"#788198":raw?"#85d1ed":t.group?"#ffd789":value<0?"#79aee9":"#4fa9a8";
    if(z!==0)for(let i=0;i<4;i++){
      const j=(i+1)%4;face([floor[i],floor[j],top[j],top[i]],i%2?"#386075":"#294d66","#28414f");
    }
    face(top,fill,t.k===selected?"#fff":"#28414f");
  }
  plot.replaceChildren();
  for(const f of queued.sort((a,b)=>b.depth-a.depth)){
    const el=document.createElementNS(ns,"polygon");
    el.setAttribute("points",f.vertices.map(p=>p.slice(0,2).join(",")).join(" "));
    el.setAttribute("fill",f.fill);el.setAttribute("stroke",f.outline);plot.append(el);
  }
  get("legend").textContent=raw?"Blue: usable raw column · grey: QA masked"
    :"Amber: grouped demo pixels · teal: nonnegative ungrouped · blue: below background · grey: unavailable";
  get("summary").textContent="Synthetic "+d.id+" / "+d.dateUtc+" · "+d.validPixels+"/"+d.tiles.length+" usable pixels · "+
    (d.backgroundPpb===null?"enhancement withheld (insufficient background pixels)":"background "+d.backgroundPpb+" ppb")+
    " · "+d.usableBackgroundCount+"/5 valid background samples (minimum 4)";
  const t=d.tiles[selected];
  get("detail").textContent="Pixel "+(t.x+1)+", "+(t.y+1)+": raw "+(t.columnPpb??"unavailable")+
    " · delta "+(t.deltaPpb??"unavailable")+" · "+(t.masked?"QA masked":d.backgroundPpb===null?"Not evaluated":(t.group??"no group"));
  const rows=d.groups.map(g=>{
    const tr=document.createElement("tr");for(const value of [g.id,g.pixels,g.peakDeltaPpb]){
      const td=document.createElement("td");td.textContent=value;tr.append(td);
    }return tr;
  });
  if(!rows.length){const tr=document.createElement("tr"),td=document.createElement("td");
    td.colSpan=3;td.textContent=d.backgroundPpb===null?"Not evaluated":"No qualifying demo groups";tr.append(td);rows.push(tr);}
  get("groups").replaceChildren(...rows);
}
get("controls").addEventListener("submit",e=>e.preventDefault());
const local=document.documentElement.dataset.preview==='yes';
const scene=get('scene'),pixel=get('pixel');
let revision=0,pending,timer,expiry=0;
function clear(message){
  revision++;
  pending?.abort();
  d=null;
  for(const id of ['plot','groups','legend','detail'])get(id).replaceChildren();
  get('summary').textContent=message;
}
function stop(){
  clearTimeout(timer);
  expiry=0;
  clear('Application sign-in required.');
  scene.replaceChildren();pixel.replaceChildren();
  get('reload').disabled=true;
}
function active(){
  if(local||Date.now()<expiry)return true;
  stop();return false;
}
async function load(){
  if(!active())return;
  clear('Loading synthetic scene...');
  const rev=revision;
  pending=new AbortController();
  const {signal}=pending;
  const timeout=setTimeout(()=>{if(rev===revision)clear('Timed out.');},12000);
  async function request(id){
    const suffix=id?'?scene='+encodeURIComponent(id):'';
    const res=await fetch('/api/p11-methane'+suffix,
      {signal,cache:'no-store',mode:'same-origin',redirect:'error'});
    if(rev!==revision)throw Error();
    if(!local&&[401,403].includes(res.status))stop();
    return read(res,id);
  }
  try{
    if(!scene.length){
      const catalog=await request(null);
      if(rev!==revision||!active())return;
      cfg=catalog;
      for(const id of cfg.scenes)scene.add(new Option(id,id));
      for(let k=0;k<cfg.width*cfg.height;k++)
        pixel.add(new Option((k%cfg.width+1)+', '+(Math.floor(k/cfg.width)+1),String(k)));
    }
    const result=await request(scene.value);
    if(rev!==revision||!active())return;
    d=result;
    render();
  }catch{
    if(rev===revision)clear('Scene unavailable or invalid.');
  }finally{clearTimeout(timeout);}
}
scene.onchange=get('reload').onclick=load;
get('angle').oninput=get('layer').oninput=pixel.oninput=render;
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
  else{stop();window.dispatchEvent(new Event('cortex:p11-ready'));}
});
