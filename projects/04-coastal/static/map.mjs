import {validate,readBody} from './contract.mjs';
const get=id=>document.getElementById(id);
const from=get('from'),to=get('to'),mode=get('mode'),status=get('status');
const preview=document.documentElement.dataset.preview==='synthetic';
let revision=0,pending,current,deadline=0,timer,scenes=[];
const angle=id=>Number(get(id).value)*Math.PI/180;
function project(x,y){
  const t=angle('pitch'),b=angle('bearing');
  // Expand the cross-shore dimension for legibility, then fit the rotated plane.
  const u=x-250,v=(45-y)*3;
  const rx=u*Math.cos(b)-v*Math.sin(b),ry=u*Math.sin(b)+v*Math.cos(b);
  const fit=Math.min(1,145/(250*Math.abs(Math.sin(b))+135*Math.abs(Math.cos(b))));
  const s=fit*900/(900+ry*fit*Math.sin(t));
  return [340+rx*s,175+ry*Math.cos(t)*s];
}
const path=line=>line.map(([x,y],i)=>(i?'L':'M')+project(x,y).join(' ')).join(' ');
function svg(parent,tag,attrs){
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
  get(parent).append(el);
  return el;
}
function draw(){
  get('transects').replaceChildren();
  get('marks').replaceChildren();
  get('baseline').setAttribute('d',current?path(current.scenes[0].line):'');
  get('selected').setAttribute('d',current?path(current.scenes[1].line):'');
  get('desc').textContent=current?'Crossings for '+current.result.first+' to '+current.result.second+
    '. Flat local grid with threefold cross-shore exaggeration. See table for values.':'No comparison loaded.';
  if(!current)return;
  for(const r of current.result.rows){
    svg('transects','path',{d:path([[r.along,0],[r.along,90]]),stroke:'#829cae','stroke-dasharray':'5 4'});
    const [tx,ty]=project(r.along,85);
    svg('transects','text',{x:tx,y:ty,fill:'white'}).textContent=r.id;
    for(const role of ['baseline','selected']){
      if(r[role]===null)continue;
      const [x,y]=project(r.along,r[role]);
      const attrs={'data-id':r.id,'data-role':role,transform:'translate('+x+' '+y+')'};
      if(role==='baseline')svg('marks','circle',{...attrs,r:6,fill:'#ffce70',stroke:'#132c39'});
      else svg('marks','path',{...attrs,d:'M0 -5L5 0L0 5L-5 0Z',fill:'#7bdfff',stroke:'#132c39'});
    }
  }
}
function row(id,values){
  const tr=document.createElement('tr');
  values.forEach((v,i)=>{
    const cell=document.createElement(i?'td':'th');
    if(!i)cell.scope='row';
    cell.textContent=v===null?'Unavailable':typeof v==='number'?v.toFixed(2):v;
    tr.append(cell);
  });
  get(id).append(tr);
}
function show(data){
  current=data;
  draw();
  data.scenes.forEach((s,i)=>row('raw',[i?'Comparison':'Baseline',s.id,s.date,s.tideM,s.datum,s.sigmaM]));
  const result=data.result;
  for(const r of result.rows){
    const delta=r.deltaM===null?null:(r.deltaM>0?'+':'')+r.deltaM.toFixed(2);
    row('rows',[r.id,r.along,r.baseline,r.selected,delta,r.combinedSigmaM,r.reason??'—']);
  }
  const diff=result.tideDifferenceM;
  status.textContent='Synthetic · '+result.first+' → '+result.second+' · Tide difference '+
    (diff===null?'unavailable':diff+' m')+(result.reason?' · Shift withheld. '+result.reason:'');
}
function clear(message){
  revision++;
  pending?.abort();
  pending=null;
  current=null;
  get('rows').replaceChildren();
  get('raw').replaceChildren();
  status.textContent=message;
  draw();
}
function reset(){
  scenes=[];
  from.replaceChildren();to.replaceChildren();
  from.disabled=to.disabled=true;
}
function end(message){
  deadline=0;clearTimeout(timer);
  get('retry').disabled=true;
  reset();clear(message);
}
function allowed(){
  if(preview||Date.now()<deadline)return true;
  end('Application sign-in required.');
  return false;
}
async function update(){
  if(!allowed())return;
  clear('Loading comparison…');
  const id=revision,controller=pending=new AbortController();
  const historical=mode.value==='historical';
  const active=()=>id===revision&&allowed();
  const timeout=setTimeout(()=>{if(active())clear('Request timed out. Reload to retry.');},15000);
  async function request(path){
    const response=await fetch('/api/p04-coastal/'+path,{signal:controller.signal,credentials:'same-origin',redirect:'error',cache:'no-store'});
    if(!active())return;
    if([401,403].includes(response.status)){end('Application sign-in required.');return;}
    if(!response.ok||historical)throw Error();
    return readBody(response);
  }
  try{
    if(!scenes.length){
      const data=await request('scenes?mode='+mode.value);
      if(!active())return;
      scenes=validate(data).scenes;
      for(const s of scenes)for(const select of [from,to])select.add(new Option(s.date+' · '+s.id,s.id));
      to.value=scenes[1].id;
      from.disabled=to.disabled=false;
    }
    const a=from.value,b=to.value;
    if(a===b)return clear('Choose two different scenes.');
    const data=await request('comparison?'+new URLSearchParams({from:a,to:b,mode:'synthetic'}));
    if(!active())return;
    validate(data,a,b);
    for(const scene of data.scenes){
      const original=scenes.find(s=>s.id===scene.id);
      if(['line','tideM','sigmaM','datum'].some(k=>JSON.stringify(original[k])!==JSON.stringify(scene[k])))throw Error();
    }
    show(data);
  }catch{
    if(active())clear(historical?'Historical data unavailable. No verified source.':'Comparison unavailable or invalid. Reload to retry.');
  }finally{clearTimeout(timeout);if(id===revision)pending=null;}
}
function start(until){
  end('Application sign-in required.');
  if(!preview){
    if(!Number.isSafeInteger(until)||until<=Date.now())return;
    deadline=until;
    timer=setTimeout(()=>end('Session expired.'),Math.min(until-Date.now(),2147483647));
  }
  get('retry').disabled=false;
  void update();
}
for(const select of [from,to])select.addEventListener('change',update);
mode.addEventListener('change',()=>{reset();void update();});
for(const id of ['pitch','bearing'])get(id).addEventListener('input',draw);
get('retry').addEventListener('click',update);
window.addEventListener('pagehide',()=>end('Session ended.'));
window.addEventListener('cortex:session',e=>{if(!preview)start(e.detail?.expiresAtMs);});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&deadline)allowed();});
function boot(){start();window.dispatchEvent(new Event('cortex:p04-ready'));}
window.addEventListener('pageshow',e=>{if(e.persisted)boot();});
boot();
