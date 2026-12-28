import {read} from './contract.mjs';
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg";
let d;
function render(){
 if(!d)return;
 const g=get("plot");g.replaceChildren();
 const f=d[get("shown").value],a=get("angle").valueAsNumber*Math.PI/180,queue=[];
 function point(x,y,z){
   x-=3;y-=2;const u=x*Math.cos(a)-y*Math.sin(a),v=x*Math.sin(a)+y*Math.cos(a);
   const depth=.76*v+.65*z,scale=51*15/(15+depth);
   return [390+u*scale,194+(.61*v-.79*z)*scale,depth];
 }
 function face(vs,fill){
   const points=vs.map(p=>point(...p));queue.push({points,fill,depth:points.reduce((sum,p)=>sum+p[2],0)/points.length});
 }
 function quad(x,y,z){return [[x-.46,y-.46,z],[x+.46,y-.46,z],[x+.46,y+.46,z],[x-.46,y+.46,z]];}
 for(const {x,y,aod} of f.pixels){
   const base=quad(x,y,0),top=quad(x,y,aod===null?0:1.45*aod);
   if(aod!==null)for(let i=0;i<4;i++){const j=(i+1)%4;face([base[i],base[j],top[j],top[i]],i%2?"#904f35":"#744431");}
   face(top,aod===null?"#9297a2":"hsl("+(24+24*aod)+" 82% "+(40+35*aod)+"%)");
 }
 for(const {points,fill} of queue.sort((a,b)=>b.depth-a.depth)){
   const p=document.createElementNS(ns,"polygon");p.setAttribute("points",points.map(p=>p.slice(0,2).join(",")).join(" "));
   p.setAttribute("fill",fill);p.setAttribute("stroke","#24384b");g.append(p);
 }
 const signed=(n,positive,negative)=>Math.abs(n).toFixed(6)+" km "+(n>=0?positive:negative);
 get("shift").textContent="Synthetic "+d.first.id+" to "+d.second.id+" / "+d.sharedCount+"/"+(d.rows*d.cols)+" shared valid pixels · "+
   (d.shift?signed(d.shift.eastKm,"east","west")+" and "+signed(d.shift.northKm,"north","south"):"shift withheld (coverage or signal insufficient)");
 const valid=f.pixels.filter(p=>p.aod!==null).length;
 get('wind').textContent=f.utc+' / '+valid+'/35 valid / '+(f.wind?
   'wind toward '+f.wind.east+' m/s east, '+f.wind.north+' m/s north':'no wind fixture');
}
function table(){
 const value=n=>n===null?'Masked':n.toFixed(3);
 for(const [i,p] of d.first.pixels.entries()){
   const q=d.second.pixels[i],row=get('rows').insertRow();
   for(const v of [(p.x+1)+', '+(p.y+1),value(p.aod),value(q.aod),
     p.aod!==null&&q.aod!==null?'Yes':'No'])row.insertCell().textContent=v;
 }
}
get('controls').onsubmit=e=>e.preventDefault();
const local=document.documentElement.dataset.preview==='yes';
const a=get('earlier'),b=get('later');
let revision=0,pending,timer,expiry=0;
function clear(message){
  revision++;
  pending?.abort();
  d=null;
  for(const id of ['plot','wind','rows'])get(id).replaceChildren();
  get('shift').textContent=message;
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
  clear('Loading synthetic frames...');
  const rev=revision;
  pending=new AbortController();
  const {signal}=pending;
  const timeout=setTimeout(()=>{if(rev===revision)clear('Timed out.');},12000);
  async function request(pair){
    const suffix=pair?'?'+new URLSearchParams({earlier:pair[0],later:pair[1]}):'';
    const res=await fetch('/api/p15-dust'+suffix,
      {signal,cache:'no-store',mode:'same-origin',redirect:'error'});
    if(rev!==revision)throw Error();
    if(!local&&[401,403].includes(res.status))stop();
    return read(res,pair);
  }
  try{
    if(!a.length){
      const {frames}=await request(null);
      if(rev!==revision||!active())return;
      for(const el of [a,b])for(const {utc,id} of frames)el.add(new Option(utc,id));
      b.value='b';
    }
    if(a.selectedIndex>=b.selectedIndex)return clear('Choose frames in time order.');
    const result=await request([a.value,b.value]);
    if(rev!==revision||!active())return;
    d=result;
    table();
    render();
  }catch{
    if(rev===revision)clear('Swath unavailable or invalid.');
  }finally{clearTimeout(timeout);}
}
a.onchange=b.onchange=get('reload').onclick=load;
get('angle').oninput=get('shown').oninput=render;
let identity;
window.addEventListener('cortex:session',({detail})=>{
  if(local)return;
  const next=detail?.identityVersion;
  if(!Number.isSafeInteger(next)||next<0)return stop();
  if(next!==identity){
    stop();
    identity=next;
    get('shown').value='second';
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
  else{stop();window.dispatchEvent(new Event('cortex:p15-ready'));}
});
