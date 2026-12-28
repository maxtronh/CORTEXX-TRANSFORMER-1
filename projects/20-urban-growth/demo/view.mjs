import {catalog,comparison} from "../../../supabase/functions/p20-urban-growth/growth.mjs";
const get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg";
for(const r of catalog().regions)get("region").add(new Option(r,r));
const color={other:"#61748b",vegetation:"#7bb794",water:"#76aee1",built:"#ffcc82",unknown:"#888499",
 "new-built":"#88e7b4","built-loss":"#ffa58b","persistent-built":"#ffcc82","non-built":"#668aa4",excluded:"#888499"};
function render(reset){
 const d=comparison(get("region").value),layer=get("layer").value,angle=get("angle").valueAsNumber*Math.PI/180;
 const opts=get("cell"),g=get("plot"),faces=[];
 if(reset||!opts.options.length){
   opts.replaceChildren(...d.cells.map(c=>new Option((c.x+1)+", "+(c.y+1),c.x+":"+c.y)));
 }
 const selected=d.cells.find(c=>c.x+":"+c.y===opts.value);
 function point(x,y,z){
   x-=3.5;y-=2.5;const u=x*Math.cos(angle)-y*Math.sin(angle),v=x*Math.sin(angle)+y*Math.cos(angle);
   const dep=.76*v+.62*z,scale=68*15/(15+dep);return [400+u*scale,230+(.59*v-.82*z)*scale,dep];
 }
 function face(coords,fill,stroke){const points=coords.map(v=>point(...v));faces.push({points,fill,stroke,depth:points.reduce((s,p)=>s+p[2],0)/points.length});}
 function corners(x,y,z){return [[x-.46,y-.46,z],[x+.46,y-.46,z],[x+.46,y+.46,z],[x-.46,y+.46,z]];}
 for(const c of d.cells){
   const {x,y}=c,v=layer==="change"?c.transition:c[layer],lights=layer==="lightsAfter";
   const h=lights?(v??0)/85:((v==="built"||v==="new-built"||v==="persistent-built") ? 0.55 : 0);
   const fill=lights?(v===null?color.unknown:"hsl(47 82% "+(25+.59*v)+"%)"):color[v];
   const b=corners(x,y,0),t=corners(x,y,h);
   for(let i=0;h>0&&i<4;i++){const j=(i+1)%4;face([b[i],b[j],t[j],t[i]],i%2?"#435e6b":"#355166","#334f60");}
   face(t,fill,c===selected?"white":"#334f60");
 }
 g.replaceChildren(...faces.sort((a,b)=>b.depth-a.depth).map(f=>{
   const polygon=document.createElementNS(ns,"polygon");
   polygon.setAttribute("points",f.points.map(p=>p.slice(0,2).join(",")).join(" "));
   polygon.setAttribute("fill",f.fill);polygon.setAttribute("stroke",f.stroke);return polygon;
 }));
 get("legend").textContent=layer==="change"?"Mint: new built · coral: built loss · gold: persistent built · blue-grey: non-built · purple: excluded":
   layer==="lightsAfter"?"Brightness and height encode the demo activity index · purple: unavailable":
   "Gold: built · green: vegetation · light blue: water · grey: other · purple: unknown";
 get("detail").textContent="Selected: "+selected.before+" → "+selected.after+
   " · lights "+(selected.lightsBefore??"unavailable")+" → "+(selected.lightsAfter??"unavailable");
 const a=d.changeHa;
 const vals=[["Built-up gain",a.gained+" ha"],["Built-up loss",a.lost+" ha"],["Net",a.net+" ha"],
   ["Comparable / excluded",a.comparable+" / "+a.excluded+" ha"],["New built-up from vegetation",a.convertedFrom.vegetation+" ha"]];
 get("metrics").replaceChildren(...vals.map(([k,v])=>{
   const group=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
   dt.textContent=k;dd.textContent=v;group.append(dt,dd);return group;
 }));
}
get("controls").addEventListener("submit",e=>e.preventDefault());
get("controls").addEventListener("input",e=>render(e.target.id==="region"));render(true);
