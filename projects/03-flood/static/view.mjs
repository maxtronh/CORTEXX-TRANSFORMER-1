import {bounds,catalog,eventId,readJson,validateExtent} from './contract.mjs';
const get=id=>document.getElementById(id);
const date=get('date'),pitch=get('pitch'),bearing=get('bearing'),mode=get('mode');
const preview=document.documentElement.dataset.preview==='synthetic';
let current=null, pending, revision=0, deadline=0, expiry;
const [west,south,east,north]=bounds;
const midLon=(west+east)/2,midLat=(south+north)/2;
const radians=n=>n*Math.PI/180;
const lonFactor=Math.cos(radians(midLat));
function point(lon,lat) {
 const x=(lon-midLon)*lonFactor*1180,y=(midLat-lat)*1180;
 const heading=radians(Number(bearing.value)),tilt=radians(Number(pitch.value));
 const rx=x*Math.cos(heading)-y*Math.sin(heading);
 const ry=x*Math.sin(heading)+y*Math.cos(heading);
 const z=ry*Math.sin(tilt), factor=760/(760+z);
 return [360+rx*factor,220+ry*Math.cos(tilt)*factor];
}
function path(points,closed=false) {
 return points.map(([lon,lat],i)=>(i?'L':'M')+point(lon,lat).map(n=>n.toFixed(1)).join(' ')).join(' ') + (closed?' Z':'');
}
function draw(){
 const lines=[];
 for(let i=0;i<=6;i++) {
  const lon=west+(east-west)*i/6,lat=south+(north-south)*i/6;
  for(const line of [[[lon,south],[lon,north]],[[west,lat],[east,lat]]]) {
   const el=document.createElementNS('http://www.w3.org/2000/svg','path');
   el.setAttribute('d',path(line));lines.push(el);
  }
 }
 get('grid').replaceChildren(...lines);

 const shapes=(current?.features??[]).map(feature=>{
   const shape=document.createElementNS('http://www.w3.org/2000/svg','path');
   shape.setAttribute('d',path(feature.geometry.coordinates[0],true));
   shape.setAttribute('data-id',feature.id);
   return shape;
 });
 get('extent').replaceChildren(...shapes);
 get('map-description').textContent=shapes.length?
   shapes.length+' synthetic shapes on a tilted grid. No terrain or depth.':'No overlay loaded.';
}
function clear(message){
 revision++;
 pending?.abort();
 pending=null;
 current=null;
 for(const name of ['time','bounds','source','summary','qa','coverage'])get(name).textContent='—';
 get('rows').replaceChildren();
 get('status').textContent=message;
 draw();
}
function end(message){
 clearTimeout(expiry);
 deadline=0;
 date.replaceChildren();
 date.disabled=get('load').disabled=true;
 clear(message);
}
function allowed(){
 if(preview||deadline>Date.now())return true;
 end('Application sign-in required.');
 return false;
}
function render(data){
 const m=data.metadata;
 current=data;
 draw();
 get('time').textContent=m.acquiredAt;
 get('source').textContent=m.source;
 get('coverage').textContent=m.coverage;
 get('qa').textContent=m.qa;
 get('bounds').textContent='W '+west+'°, S '+south+'°, E '+east+'°, N '+north+'°';
 for(const f of current.features){
   const tr=document.createElement('tr');
   for(const value of [f.id,f.geometry.type,f.geometry.coordinates[0].length-1]){
     const td=document.createElement('td');td.textContent=value;tr.append(td);
   }
   get('rows').append(tr);
 }
 const summary=m.availability==='no-data'?'No usable data for this acquisition.':
   m.availability==='empty'?'Valid empty collection. No flood inference.':
   current.features.length+' illustrative polygon(s).';
 get('summary').textContent=summary;
 get('status').textContent='Synthetic · '+m.acquisitionId+' · '+summary;
}
async function load(refresh=false){
 if(!allowed())return;
 clear('Loading…');
 const id=revision, controller=pending=new AbortController();
 const timer=setTimeout(()=>{if(id===revision)clear('Request timed out. Retry.');},15000);
 const active=()=>id===revision&&allowed();
 const historical=mode.value==='historical';
 const request=async path=>{
   const response=await fetch('/api/p03-flood/'+path,{
     signal:controller.signal,credentials:'same-origin',cache:'no-store',redirect:'error'
   });
   if(!active())return;
   if([401,403].includes(response.status)){end('Application sign-in required.');return;}
   if(!response.ok||historical)throw Error();
   return readJson(response);
 };
 try{
   if(refresh||historical||!date.value){
     date.disabled=true;
     date.replaceChildren();
     const data=await request('events?mode='+mode.value);
     if(!active())return;
     const event=catalog(data);
     for(const a of event.acquisitions)date.add(new Option(a.acquiredAt+' · synthetic',a.id));
     date.disabled=false;
   }
   const scene=date.value;
   const q=new URLSearchParams({event:eventId,acquisition:scene,mode:'synthetic'});
   const data=await request('extent?'+q);
   if(active()&&date.value===scene)render(validateExtent(data,scene));
 }catch{
   if(active())clear(historical?'Historical mode unavailable. No verified source.':'Scene unavailable or invalid. Retry.');
 }finally{
   clearTimeout(timer);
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
 get('load').disabled=false;
 void load(true);
}
date.addEventListener('change',()=>load());
mode.addEventListener('change',()=>load(true));
get('load').addEventListener('click',()=>load());
for(const input of [pitch,bearing])input.addEventListener('input',draw);
window.addEventListener('pagehide',()=>end('Session ended.'));
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&deadline)allowed();});
window.addEventListener('cortex:session',e=>{if(!preview)start(e.detail?.expiresAtMs);});
function boot(){start();window.dispatchEvent(new Event('cortex:p03-ready'));}
window.addEventListener('pageshow',e=>{if(e.persisted)boot();});
boot();
