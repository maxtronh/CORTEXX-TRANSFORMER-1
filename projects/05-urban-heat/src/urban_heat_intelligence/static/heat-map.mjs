import {dates,limit,readBounded,validate,summarize,verifySummary} from './heat-contract.mjs';
const get=id=>document.getElementById(id);
const local=document.documentElement.dataset.preview==='synthetic';
const fileOnly=location.pathname==='/static/heat-map.html'&&!local;
const hosted=!local&&!fileOnly;
const date=get('date'),status=get('status'),button=get('load');
let packet,pending,generation=0,expiry,deadline=0;
for(const d of dates)date.add(new Option(d==='all'?'All three dates':d,d));
get('connection').textContent=local?'Local synthetic preview':fileOnly?'Local file only':'Hosted · app sign-in required';
get('file-label').hidden=!fileOnly;
get('date-label').hidden=button.hidden=fileOnly;
const svg=(tag,attributes)=>{
 const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const [k,v] of Object.entries(attributes)) n.setAttribute(k,String(v));
 return n;
};

function clear(message){
  generation++;
  pending?.abort();
  pending=packet=null;
  get('columns').replaceChildren();
  get('rows').replaceChildren();
  get('legend').textContent=get('summary').textContent='';
  status.textContent=message;
}
function end(message){
  clearTimeout(expiry);
  deadline=0;
  button.disabled=date.disabled=true;
  clear(message);
}
function allowed(){
  if(!hosted||deadline>Date.now())return true;
  end('Application sign-in required.');
  return false;
}
function show(input,summary,expected){
  const checked=validate(input,expected);
  verifySummary(summary,summarize(checked,expected));
  packet=checked;
  const n=summary.valid_cells;
  status.textContent='Nagpur · synthetic · '+(packet.date==='all'?'all dates':packet.date)+' · '+n+' of '+packet.cells.length+' cells with values.';
  if(!n)status.textContent+=' No usable readings. Missing values are not zero.';
  const mean=summary.mean_of_cell_means_uhi_delta_c;
  get('summary').textContent=summary.aggregation+(n?' LST '+summary.mean_of_cell_means_lst_c.toFixed(2)+
    ' °C · anomaly '+signed(mean)+' °C · '+summary.hotspots+' fixture flags.':'');
  draw();
}
async function load(){
  if(!allowed())return;
  clear('Loading synthetic cells…');
  const id=generation,expected=date.value,controller=pending=new AbortController();
  const active=()=>id===generation&&allowed();
  const timer=setTimeout(()=>{if(active())clear('Timed out. Reload to retry.');},15000);
  try{
    if(fileOnly){
      const file=get('file').files[0];
      if(!file||file.size>limit)throw Error();
      const input=await readBounded(new Response(file));
      if(active())show(input,summarize(input));
      return;
    }
    const q=new URLSearchParams({mode:'synthetic',date:expected});
    const response=await fetch('/api/p05-urban-heat/map?'+q,{
      credentials:'same-origin',cache:'no-store',signal:controller.signal,redirect:'error'});
    if(!active())return;
    if([401,403].includes(response.status))return end('Application sign-in required.');
    if(!response.ok)throw Error();
    const result=await readBounded(response);
    if(active()&&date.value===expected)show(result.packet,result.summary,expected);
  }catch{if(active())clear('Heat data unavailable or invalid. No substitute data loaded.');}
  finally{clearTimeout(timer);if(id===generation)pending=null;}
}
const signed=v=>(v>0?'+':'')+v.toFixed(2);
function draw(){
  if(!packet)return;
  const cells=packet.cells.filter(c=>c.valid_scenes>0),key=get('metric').value;
  const anomaly=key==='mean_uhi_delta_c',fmt=n=>anomaly?signed(n):n.toFixed(2);
  const metric=anomaly?' °C difference':' °C surface';
  get('columns').replaceChildren();
  if(cells.length){
    const values=cells.map(c=>c[key]),lo=Math.min(...values),hi=Math.max(...values);
    const b=Number(get('bearing').value)*Math.PI/180,t=Number(get('pitch').value)*Math.PI/180;
    const projected=cells.map(c=>{
      const u=(c.lon-79.085)*1350,v=(21.14-c.lat)*1250;
      const x=u*Math.cos(b)-v*Math.sin(b),y=u*Math.sin(b)+v*Math.cos(b);
      return {c,x,y};
    }).sort((a,b)=>a.y-b.y);
    for(const {c,x,y} of projected){
      const scale=950/(950+y*Math.sin(t)),cx=360+x*scale,cy=251+y*Math.cos(t)*scale;
      const v=c[key],norm=hi===lo ? 0.5:(v-lo)/(hi-lo);
      const height=(8+78*norm)*scale,w=10*scale;
      const fill='hsl('+Math.round(216-200*norm)+' 78% 60%)';
      const column=svg('rect',{x:cx-w/2,y:cy-height,width:w,height,fill,'data-cell':c.id});
      const title=svg('title',{});title.textContent=c.id+' · '+fmt(v)+metric;column.append(title);
      get('columns').append(column,svg('ellipse',{cx,cy:cy-height,rx:w/2,ry:2,fill,stroke:'#23384b'}));
    }
    get('legend').textContent='Range '+fmt(lo)+' to '+fmt(hi)+metric+
      '. Graphical height uses this range only. Negative anomalies plot above the plane. Missing cells have no column.';
  }
  get('rows').replaceChildren(...packet.cells.map(c=>{
    const tr=document.createElement('tr');tr.dataset.cell=c.id;
    for(const value of [c.id,c.zone,c.valid_scenes?fmt(c[key])+metric:'Missing',c.valid_scenes,
                       c.valid_scenes?(c.hotspot?'Yes':'No'):'Unavailable']){
      const td=document.createElement(tr.children.length?'td':'th');
      if(!tr.children.length)td.scope='row';
      td.textContent=value;tr.append(td);
    }
    return tr;
  }));
}
function start(until){
  end('Application sign-in required.');
  if(fileOnly){status.textContent='Choose a synthetic export. Files stay in this browser.';return;}
  if(hosted){
    if(!Number.isSafeInteger(until)||until<=Date.now())return;
    deadline=until;
    expiry=setTimeout(()=>end('Session expired.'),Math.min(until-Date.now(),2147483647));
  }
  date.disabled=button.disabled=false;
  void load();
}
for(const id of ['pitch','bearing'])get(id).addEventListener('input',draw);
get('metric').addEventListener('change',draw);
date.addEventListener('change',load);
button.addEventListener('click',load);
if(fileOnly)get('file').addEventListener('change',load);
window.addEventListener('pagehide',()=>end('Session ended.'));
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&deadline)allowed();});
window.addEventListener('cortex:session',e=>{if(hosted)start(e.detail?.expiresAtMs);});
function boot(){start();window.dispatchEvent(new Event('cortex:p05-ready'));}
window.addEventListener('pageshow',e=>{if(e.persisted)boot();});
boot();
