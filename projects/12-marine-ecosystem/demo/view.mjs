import {read} from './contract.mjs';
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg";
let d,cfg;
const num=(v,d=2)=>v===null?"Unavailable":v.toFixed(d);
function render(){
  if(!d)return;
  const metric=get("metric").value,angle=get("angle").valueAsNumber*Math.PI/180;
  const selected=Number(get("tile").value),plot=get("plot"),faces=[];
  function point(x,y,z){
    x-=(cfg.width-1)/2;y-=(cfg.height-1)/2;
    const p=x*Math.cos(angle)-y*Math.sin(angle),q=x*Math.sin(angle)+y*Math.cos(angle);
    const depth=.75*q+.6*z, scale=57*14/(14+depth);
    return [390+p*scale,213+(.60*q-.80*z)*scale,depth];
  }
  function face(points,fill,outline){
    const vertices=points.map(p=>point(...p));
    faces.push({vertices,fill,outline,depth:vertices.reduce((a,v)=>a+v[2],0)/vertices.length});
  }
  function square(x,y,z){return [[x-.465,y-.465,z],[x+.465,y-.465,z],[x+.465,y+.465,z],[x-.465,y+.465,z]];}
  for(const t of d.tiles){
    const value=t[metric],z=value===null?0:metric==="chlorophyll"?value*1.4:
      metric==="sst"?(value-22)/4:(value-1)*1.9;
    const fill=t.land?"#847658":value===null?"#7c8594":metric==="chlorophyll"?"#65ddbc":
      metric==="sst"?"#ffc387":value<1?"#9bbfff":"#73edcb";
    const top=square(t.x,t.y,z),base=square(t.x,t.y,0);
    if(z!==0)for(let i=0;i<4;i++){
      const j=(i+1)%4;
      face([base[i],base[j],top[j],top[i]],i%2?"#33687a":"#254958","#244052");
    }
    face(top,fill,t.id===selected?"white":"#203549");
  }
  plot.replaceChildren(...faces.sort((a,b)=>b.depth-a.depth).map(f=>{
    const el=document.createElementNS(ns,"polygon");
    el.setAttribute("points",f.vertices.map(p=>p.slice(0,2).join(",")).join(" "));
    el.setAttribute("fill",f.fill);el.setAttribute("stroke",f.outline);return el;
  }));
  const r=d.summary,m=d.tiles[selected];
  get("legend").textContent=(metric==="ratio"?"Blue: below baseline · teal: at or above baseline":
    metric==="chlorophyll"?"Teal: chlorophyll-a":"Orange: sea-surface temperature (height measured relative to 22°C)")+
    " · grey: unavailable · tan: land";
  const count=n=>n+'/'+r.waterPixels;
  get('coverage').textContent='Synthetic '+d.month+' / 6 land / 24 water / chlorophyll '+count(r.chlorophyllValid)+
    ' / SST '+count(r.sstValid)+' / seasonal ratio '+count(r.ratioValid);
  get('detail').textContent='Tile '+m.id+' / Chlorophyll '+num(m.chlorophyll,3)+' mg/m\u00b3 / SST '+num(m.sst,1)+
    ' \u00b0C / seasonal ratio '+num(m.ratio,5)+' / baseline '+num(m.baseline,4)+' mg/m\u00b3 ('+
    m.baselineCount+'/'+d.minYears+' samples, 2022-2024)';
  get('paired').textContent=count(r.pairedPixels)+' common water tiles / mean chlorophyll '+
    num(r.pairedMeanChlorophyll,6)+' mg/m\u00b3 / mean SST '+num(r.pairedMeanSst,6)+' \u00b0C';
}
get('controls').addEventListener('submit',e=>e.preventDefault());
const local=document.documentElement.dataset.preview==='yes';
const month=get('month'),tile=get('tile');
let revision=0,pending,timer,expiry=0;
function clear(message){
  revision++;
  pending?.abort();
  d=null;
  for(const id of ['plot','paired','legend','detail'])get(id).replaceChildren();
  get('coverage').textContent=message;
}
function stop(){
  clearTimeout(timer);
  expiry=0;
  clear('Application sign-in required.');
  month.replaceChildren();tile.replaceChildren();
  get('reload').disabled=true;
}
function active(){
  if(local||Date.now()<expiry)return true;
  stop();return false;
}
async function load(){
  if(!active())return;
  clear('Loading synthetic month...');
  const rev=revision;
  pending=new AbortController();
  const {signal}=pending;
  const timeout=setTimeout(()=>{if(rev===revision)clear('Timed out.');},12000);
  async function request(id){
    const suffix=id?'?month='+encodeURIComponent(id):'';
    const res=await fetch('/api/p12-marine'+suffix,
      {signal,cache:'no-store',mode:'same-origin',redirect:'error'});
    if(rev!==revision)throw Error();
    if(!local&&[401,403].includes(res.status))stop();
    return read(res,id);
  }
  try{
    if(!month.length){
      const catalog=await request(null);
      if(rev!==revision||!active())return;
      cfg=catalog;
      for(const id of cfg.months)month.add(new Option(id,id));
    }
    const result=await request(month.value);
    if(rev!==revision||!active())return;
    d=result;
    if(!tile.length)for(const t of d.tiles.filter(t=>!t.land))
      tile.add(new Option('Tile '+t.id+' ('+(t.x+1)+', '+(t.y+1)+')',String(t.id)));
    render();
  }catch{
    if(rev===revision)clear('Month unavailable or invalid.');
  }finally{clearTimeout(timeout);}
}
month.onchange=get('reload').onclick=load;
get('angle').oninput=get('metric').oninput=tile.oninput=render;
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
  else{stop();window.dispatchEvent(new Event('cortex:p12-ready'));}
});
