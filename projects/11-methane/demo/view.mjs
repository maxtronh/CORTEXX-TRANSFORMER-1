import {analyze,catalog} from "../../../supabase/functions/p11-methane/column.mjs";
const get=id=>document.getElementById(id), cfg=catalog();
for(const id of cfg.scenes)get("scene").add(new Option(id,id));
for(let i=0;i<cfg.width*cfg.height;i++)get("pixel").add(new Option((i%cfg.width+1)+", "+(Math.floor(i/cfg.width)+1),String(i)));
const ns="http://www.w3.org/2000/svg";
function render(){
  const d=analyze(get("scene").value), raw=get("layer").value==="raw";
  const angle=get("angle").valueAsNumber*Math.PI/180;
  const selected=Number(get("pixel").value), plot=get("plot");
  function point(x,y,z){
    x-=(cfg.width-1)/2;y-=(cfg.height-1)/2;
    const u=x*Math.cos(angle)-y*Math.sin(angle), v=x*Math.sin(angle)+y*Math.cos(angle);
    const depth=v*.8+z*.6, f=66*15/(15+depth);
    return [400+u*f,235+(v*.59-z*.81)*f,depth];
  }
  const queued=[];
  function face(coords,fill,outline){
    const vertices=coords.map(p=>point(...p));
    queued.push({vertices,fill,outline,depth:vertices.reduce((a,p)=>a+p[2],0)/vertices.length});
  }
  function square(x,y,z){return [[x-.46,y-.46,z],[x+.46,y-.46,z],[x+.46,y+.46,z],[x-.46,y+.46,z]];}
  for(const t of d.tiles){
    const value=raw?t.columnPpb:t.deltaPpb;
    // For visibility raw heights use a fixed display offset, not the per-scene baseline.
    const z=value===null?0:raw?(value-1860)/44:value/40;
    const top=square(t.x,t.y,z), floor=square(t.x,t.y,0);
    const fill=value===null?"#788198":raw?"#85d1ed":t.group?"#ffd789":value<0?"#79aee9":"#4fa9a8";
    if(z!==0)for(let i=0;i<4;i++){
      const j=(i+1)%4;face([floor[i],floor[j],top[j],top[i]],i%2?"#386075":"#294d66","#28414f");
    }
    face(top,fill,t.k===selected?"#fff":"#28414f");
  }
  plot.replaceChildren();
  for(const f of queued.sort((a,b)=>b.depth-a.depth)){
    const el=document.createElementNS(ns,"polygon");
    el.setAttribute("points",f.vertices.map(p=>p.slice(0,2).join(",")).join(" "));
    el.setAttribute("fill",f.fill);el.setAttribute("stroke",f.outline);plot.append(el);
  }
  get("legend").textContent=raw?"Blue: usable raw column · grey: QA masked"
    :"Amber: grouped demo pixels · teal: nonnegative ungrouped · blue: below background · grey: unavailable";
  get("summary").textContent=d.dateUtc+" · "+d.validPixels+"/"+d.tiles.length+" usable pixels · "+
    (d.backgroundPpb===null?"enhancement withheld (insufficient background pixels)":"background "+d.backgroundPpb+" ppb")+
    " · "+d.usableBackgroundCount+" valid background samples";
  const t=d.tiles[selected];
  get("detail").textContent="Pixel "+(t.x+1)+", "+(t.y+1)+": raw "+(t.columnPpb??"unavailable")+
    " · delta "+(t.deltaPpb??"unavailable")+" · "+(t.masked?"QA masked":(t.group??"no group"));
  const rows=d.groups.map(g=>{
    const tr=document.createElement("tr");for(const value of [g.id,g.pixels,g.peakDeltaPpb]){
      const td=document.createElement("td");td.textContent=value;tr.append(td);
    }return tr;
  });
  if(!rows.length){const tr=document.createElement("tr"),td=document.createElement("td");
    td.colSpan=3;td.textContent=d.backgroundPpb===null?"Not evaluated":"No qualifying demo groups";tr.append(td);rows.push(tr);}
  get("groups").replaceChildren(...rows);
}
get("controls").addEventListener("submit",e=>e.preventDefault());
get("controls").addEventListener("input",render);
render();
