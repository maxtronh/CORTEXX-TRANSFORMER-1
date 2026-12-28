const get=id=>document.getElementById(id);
const maxBytes=750000,maxCells=2500;
let packet=null, loadNumber=0;
function valid(p){
 return p?.version===1 && p.data_mode==='synthetic_fixture' && typeof p.study==='string' &&
  Array.isArray(p.cells) && p.cells.length>0 && p.cells.length<=maxCells &&
  new Set(p.cells.map(c=>c?.id)).size===p.cells.length && p.cells.every(c=>c &&
   typeof c.id==='string' && typeof c.zone==='string' && Number.isFinite(c.lat) && Math.abs(c.lat)<=90 &&
   Number.isFinite(c.lon) && Math.abs(c.lon)<=180 && Number.isFinite(c.mean_lst_c) &&
   Number.isFinite(c.mean_uhi_delta_c) && Number.isInteger(c.valid_scenes) && c.valid_scenes>=0);
}
const svg=(tag,attributes)=>{
 const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
 for(const [k,v] of Object.entries(attributes)) n.setAttribute(k,String(v));
 return n;
};
function clear(){packet=null;get('columns').replaceChildren();get('rows').replaceChildren();get('legend').textContent='';}
async function load(){
 const generation=++loadNumber;clear();
 const file=get('file').files?.[0];
 if(!file||file.size>maxBytes){get('status').textContent='Choose a JSON export of at most 750 KB.';return;}
 try{
   const p=JSON.parse(await file.text());
   if(generation!==loadNumber)return;
   if(!valid(p))throw Error('Invalid synthetic export.');
   packet=p;draw();
 }catch{if(generation===loadNumber)get('status').textContent='This is not a supported synthetic Project 05 export.';}
}
function draw(){
 if(!packet)return;
 const {cells,study}=packet, key=get('metric').value, mode=key==='mean_lst_c';
 const metric=mode?'°C surface':'°C difference';
 const values=cells.map(c=>c[key]), lo=Math.min(...values),hi=Math.max(...values);
 const lon=cells.map(c=>c.lon),lat=cells.map(c=>c.lat),west=Math.min(...lon),south=Math.min(...lat);
 const dx=Math.max(Math.max(...lon)-west,0.0001),dy=Math.max(Math.max(...lat)-south,0.0001);
 const bearing=Number(get('bearing').value)*Math.PI/180;
 const normal=v=>hi===lo?0.5:(v-lo)/(hi-lo);
 const projected=cells.map(c=>{
   const x=((c.lon-west)/dx-.5)*360,y=(.5-(c.lat-south)/dy)*285;
   const rx=x*Math.cos(bearing)-y*Math.sin(bearing),ry=x*Math.sin(bearing)+y*Math.cos(bearing);
   const value=c[key], normalized=normal(value);
   return {c,rx,ry,value,normalized};
 }).sort((a,b)=>a.ry-b.ry);
 get('columns').replaceChildren();
 for(const {c,rx,ry,value,normalized} of projected){
   const scale=740/(740+ry*.58),x=360+rx*scale,y=270+ry*.53*scale;
   const h=(10+95*normalized)*scale,w=Math.max(3,11*scale);
   const color='hsl('+Math.round(220-198*normalized)+' 75% 57%)';
   const column=svg('rect',{x:x-w/2,y:y-h,width:w,height:h,fill:color,stroke:'#243240','stroke-width':.7});
   const name=svg('title',{});name.textContent=c.id+': '+value.toFixed(2)+' '+metric;column.append(name);
   get('columns').append(column,svg('ellipse',{cx:x,cy:y-h,rx:w/2,ry:2.2*scale,fill:color,stroke:'#243240','stroke-width':.7}));
 }
 get('legend').textContent='Blue = '+lo.toFixed(2)+'; warm = '+hi.toFixed(2)+' '+metric+'. Height scales to this export range, not a physical elevation.';
 const rows=projected.sort((a,b)=>b.value-a.value).slice(0,100);
 get('rows').replaceChildren(...rows.map(({c,value})=>{
   const tr=document.createElement('tr');
   for(const valueText of [c.id,c.zone,value.toFixed(2)+' '+metric,String(c.valid_scenes)]){
     const td=document.createElement('td');td.textContent=valueText;tr.append(td);
   }
   return tr;
 }));
 get('status').textContent=study+' · '+cells.length+' synthetic cells · showing '+rows.length+' table rows.';
}
get('file').addEventListener('change',load);
get('metric').addEventListener('change',draw);
get('bearing').addEventListener('input',draw);
