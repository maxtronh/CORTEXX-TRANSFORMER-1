import {scenes,transects,compare} from '/coast.mjs';
const get=id=>document.getElementById(id);
for(const s of scenes){
 for(const id of ['from','to'])get(id).add(new Option(s.date+' · '+s.id,s.id));
}
get('to').value=scenes[1].id;
function project(x,y){
 const t=Number(get('pitch').value)*Math.PI/180;
 const u=x-250,v=(45-y)*2, z=v*Math.sin(t), scale=620/(620+z);
 return [340+u*scale,176+v*Math.cos(t)*scale].map(n=>n.toFixed(1)).join(' ');
}
const path=line=>line.map(([x,y],i)=>(i?'L':'M')+project(x,y)).join(' ');
function draw(){
 const a=scenes.find(s=>s.id===get('from').value),b=scenes.find(s=>s.id===get('to').value);
 get('baseline').setAttribute('d',path(a.line));get('selected').setAttribute('d',path(b.line));
 const layer=get('transects');layer.replaceChildren();
 for(const t of transects){
  const node=document.createElementNS('http://www.w3.org/2000/svg','path');
  node.setAttribute('d',path([[t.along,0],[t.along,90]]));node.setAttribute('stroke','#829cae');
  node.setAttribute('stroke-dasharray','5 4');layer.append(node);
 }
 const result=compare(a,b), rows=get('rows');rows.replaceChildren();
 if(!result){get('status').textContent='Choose two different scenes.';return;}
 get('status').textContent=result.comparable?'Demo tide difference: '+result.tideDifferenceM.toFixed(2)+' m.':
   'Shift withheld: '+result.reason;
 for(const r of result.rows){
  const row=document.createElement('tr');
  for(const item of [r.id,r.baseline,r.selected,r.deltaM,r.combinedSigmaM]){
   const c=document.createElement(row.children.length?'td':'th');
   if(!row.children.length)c.scope='row';
   c.textContent=item===null?'Unavailable':typeof item==='number'?item.toFixed(2):item;row.append(c);
  }
  rows.append(row);
 }
}
for(const key of ['from','to','pitch'])get(key).addEventListener(key==='pitch'?'input':'change',draw);
draw();
