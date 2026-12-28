import {read} from './contract.mjs';
let d;
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg";
const color={other:"#61748b",vegetation:"#7bb794",water:"#76aee1",built:"#ffcc82",unknown:"#a5a5a5",
 "new-built":"#88e7b4","built-loss":"#ffa58b","persistent-built":"#ffcc82","non-built":"#668aa4",excluded:"#a5a5a5"};
function render(reset){
 if(!d)return;
 const layer=get("layer").value,angle=get("angle").valueAsNumber*Math.PI/180;
 const opts=get("cell"),g=get("plot"),faces=[];
 if(reset||!opts.options.length){
   opts.replaceChildren(...d.cells.map(c=>new Option((c.x+1)+", "+(c.y+1),c.x+":"+c.y)));
 }
 const selected=d.cells.find(c=>c.x+":"+c.y===opts.value);
 function point(x,y,z){
   x-=3.5;y-=2.5;const u=x*Math.cos(angle)-y*Math.sin(angle),v=x*Math.sin(angle)+y*Math.cos(angle);
   const dep=.76*v+.62*z,scale=44*15/(15+dep);return [400+u*scale,195+(.59*v-.82*z)*scale,dep];
 }
 function face(coords,fill,stroke,key){const points=coords.map(v=>point(...v));faces.push({points,fill,stroke,key,depth:points.reduce((s,p)=>s+p[2],0)/points.length});}
 function corners(x,y,z){return [[x-.46,y-.46,z],[x+.46,y-.46,z],[x+.46,y+.46,z],[x-.46,y+.46,z]];}
 for(const c of d.cells){
   const {x,y}=c,v=layer==="change"?c.transition:c[layer],lights=layer==="lightsAfter";
   const h=lights?(v??0)/85:((v==="built"||v==="new-built"||v==="persistent-built") ? 0.55 : 0);
   const fill=lights?(v===null?color.unknown:"hsl(47 82% "+(25+.59*v)+"%)"):color[v];
   const b=corners(x,y,0),t=corners(x,y,h);
   for(let i=0;h>0&&i<4;i++){const j=(i+1)%4;face([b[i],b[j],t[j],t[i]],i%2?"#435e6b":"#355166","#334f60");}
   face(t,fill,c===selected?"white":"#334f60",x+":"+y);
 }
 g.replaceChildren(...faces.sort((a,b)=>b.depth-a.depth).map(f=>{
   const polygon=document.createElementNS(ns,"polygon");
   if(f.key)polygon.dataset.cell=f.key;
   polygon.setAttribute("points",f.points.map(p=>p.slice(0,2).join(",")).join(" "));
   polygon.setAttribute("fill",f.fill);polygon.setAttribute("stroke",f.stroke);return polygon;
 }));
 get("legend").textContent=layer==="change"?"Mint: new built · coral: built loss · gold: persistent built · blue-grey: non-built · grey: excluded":
   layer==="lightsAfter"?"Brightness and height encode the demo activity index · grey: unavailable":
   "Gold: built · green: vegetation · light blue: water · slate: other · grey: unknown";
 get("detail").textContent="Synthetic "+d.region+" / "+selected.transition+" / "+selected.before+" → "+selected.after+
   " · lights "+(selected.lightsBefore??"unavailable")+" → "+(selected.lightsAfter??"unavailable");
 const a=d.changeHa;
 const vals=[["Built-up gain",a.gained+" ha"],["Built-up loss",a.lost+" ha"],["Persistent built",a.persistent+" ha"],["Net",(a.net>0?"+":"")+a.net+" ha"],
   ["Comparable / excluded",a.comparable+" / "+a.excluded+" ha"],["Gain from other / vegetation / water",[a.convertedFrom.other,a.convertedFrom.vegetation,a.convertedFrom.water].join(" / ")+" ha"]];
 get("metrics").replaceChildren(...vals.map(([k,v])=>{
   const group=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
   dt.textContent=k;dd.textContent=v;group.append(dt,dd);return group;
 }));
}
get("controls").addEventListener("submit",e=>e.preventDefault());
const local=document.documentElement.dataset.preview==='yes';
const picker=get('region');
let revision=0,pending,timer,expiry=0;
function clear(message){
  revision++;
  pending?.abort();
  d=null;
  for(const id of ['plot','legend','metrics','cell','rows'])get(id).replaceChildren();
  get('detail').textContent=message;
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
  clear('Loading synthetic grid...');
  const rev=revision;
  pending=new AbortController();
  const {signal}=pending;
  const timeout=setTimeout(()=>{if(rev===revision)clear('Timed out.');},12000);
  async function request(id){
    const suffix=id?'?region='+encodeURIComponent(id):'';
    const res=await fetch('/api/p20-urban-growth'+suffix,
      {signal,cache:'no-store',mode:'same-origin',redirect:'error'});
    if(rev!==revision)throw Error();
    if(!local&&[401,403].includes(res.status))stop();
    return read(res,id);
  }
  try{
    if(!picker.length){
      const catalog=await request(null);
      if(rev!==revision||!active())return;
      for(const id of catalog.regions)picker.add(new Option(id,id));
    }
    const result=await request(picker.value);
    if(rev!==revision||!active())return;
    d=result;
    for(const c of d.cells){
      const row=get('rows').insertRow();
      row.dataset.cell=c.x+':'+c.y;
      const th=document.createElement('th');
      th.scope='row';
      th.textContent=(c.x+1)+', '+(c.y+1);
      row.append(th);
      for(const value of [c.before,c.after,c.transition,c.lightsBefore,c.lightsAfter])
        row.insertCell().textContent=value??'Unavailable';
    }
    render(true);
  }catch{
    if(rev===revision)clear('Grid unavailable or invalid.');
  }finally{clearTimeout(timeout);}
}
picker.onchange=get('reload').onclick=load;
for(const id of ['angle','layer','cell'])get(id).oninput=()=>render(false);
let identity;
window.addEventListener('cortex:session',({detail})=>{
  if(local)return;
  const next=detail?.identityVersion;
  if(!Number.isSafeInteger(next)||next<0)return stop();
  if(identity!==next){stop();identity=next;get('layer').value='change';}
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
  else{stop();window.dispatchEvent(new Event('cortex:p20-ready'));}
});
