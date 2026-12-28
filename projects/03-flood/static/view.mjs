import {event,extent} from '/demo.mjs';
const get=id=>document.getElementById(id);
const date=get('date'), pitch=get('pitch'), bearing=get('bearing');
for(const scene of event.acquisitions) date.add(new Option(scene.acquiredAt+' · synthetic',scene.id));
const [west,south,east,north]=event.bounds;
const midLon=(west+east)/2,midLat=(south+north)/2;
const radians=n=>n*Math.PI/180;
const lonFactor=Math.cos(radians(midLat));
function point(lon,lat) {
 const x=(lon-midLon)*lonFactor*1500,y=(midLat-lat)*1500;
 const heading=radians(Number(bearing.value)),tilt=radians(Number(pitch.value));
 const rx=x*Math.cos(heading)-y*Math.sin(heading);
 const ry=x*Math.sin(heading)+y*Math.cos(heading);
 const z=ry*Math.sin(tilt), factor=760/(760+z);
 return [360+rx*factor,220+ry*Math.cos(tilt)*factor];
}
function path(points,closed=false) {
 return points.map(([lon,lat],i)=>(i?'L':'M')+point(lon,lat).map(n=>n.toFixed(1)).join(' ')).join(' ') + (closed?' Z':'');
}
function draw() {
 const scene=event.acquisitions.find(row=>row.id===date.value);
 if(!scene)return;
 const f=extent(scene);
 const lines=[];
 for(let i=0;i<=6;i++) {
  const lon=west+(east-west)*i/6,lat=south+(north-south)*i/6;
  for(const line of [[[lon,south],[lon,north]],[[west,lat],[east,lat]]]) {
   const el=document.createElementNS('http://www.w3.org/2000/svg','path');
   el.setAttribute('d',path(line));lines.push(el);
  }
 }
 get('grid').replaceChildren(...lines);
 get('extent').setAttribute('d',path(f.features[0].geometry.coordinates[0],true));
 get('status').textContent='Synthetic scene: '+scene.id;
 get('time').textContent=scene.acquiredAt;
 get('bounds').textContent='W '+west+'°, S '+south+'°, E '+east+'°, N '+north+'°';
 get('summary').textContent='One illustrative polygon; no measured area, depth or forecast.';
}
date.addEventListener('change',draw);
for(const input of [pitch,bearing]) input.addEventListener('input',draw);
draw();
