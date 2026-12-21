import { catalog, screen } from "../../../supabase/functions/p09-landslide/screen.mjs";
const get=id=>document.getElementById(id);
const ns="http://www.w3.org/2000/svg";
const cases = catalog().cases;
const palettes={both:"#fb9972","slope-only":"#e6c774","rain-only":"#71bee5",neither:"#7aaa92",unassessed:"#8a779a"};
for(const id of cases)get("scenario").add(new Option(id,id));
get("scenario").value="wet-demo";
for(const t of screen(cases[0]).tiles)get("cell").add(new Option((t.x+1)+", "+(t.y+1),t.x+":"+t.y));
function render(){
  const result=screen(get("scenario").value);
  const kind=get("layer").value;
  const turn=get("rotation").valueAsNumber*Math.PI/180, pitch=get("pitch").valueAsNumber*Math.PI/180;
  const selected=get("cell").value;
  const mesh=get("mesh");
  function project(x,y,z){
    x-=3.5;y-=3.5;z=(z-315)/result.spacingM;
    const horizontal=x*Math.cos(turn)-y*Math.sin(turn);
    const depth=x*Math.sin(turn)+y*Math.cos(turn);
    const far=depth*Math.cos(pitch)+z*Math.sin(pitch);
    const scale=61*13/(13+far);
    return [405+horizontal*scale,258+(depth*Math.sin(pitch)-z*Math.cos(pitch))*scale,far];
  }
  function color(tile){
    if(kind==="screen")return palettes[tile.diagnostic];
    const value=kind==="rain"?tile.rainfallMm:tile.slopeDeg;
    if(value===null)return palettes.unassessed;
    const max=kind==="rain"?150:55;
    return "hsl("+(kind==="rain"?202:39)+" 66% "+(27+50*Math.min(1,value/max))+"%)";
  }
  const faces=[];
  for(const tile of result.tiles) {
    if(tile.missingTerrain)continue;
    const {x,y}=tile;
    const points=[[x,y],[x+1,y],[x+1,y+1],[x,y+1]].map(([i,j])=>project(i,j,result.vertices[j][i]));
    for(const vertices of [[points[0],points[1],points[3]],[points[1],points[2],points[3]]])
      faces.push({tile,vertices,z:vertices.reduce((a,p)=>a+p[2],0)/3});
  }
  mesh.replaceChildren();
  for(const {tile,vertices} of faces.sort((a,b)=>b.z-a.z)){
    const el=document.createElementNS(ns,"polygon");
    el.setAttribute("points",vertices.map(p=>p.slice(0,2).join(",")).join(" "));
    el.setAttribute("fill",color(tile));
    el.setAttribute("stroke",tile.x+":"+tile.y===selected?"#fff":"#253949");
    el.setAttribute("stroke-width",tile.x+":"+tile.y===selected?"2":"1");
    const label=document.createElementNS(ns,"title");label.textContent="Cell "+(tile.x+1)+", "+(tile.y+1);
    el.append(label);mesh.append(el);
  }
  get("legend").textContent=kind==="screen"
    ?"Coral: both · gold: slope only · blue: rainfall only · green: neither · purple: missing rainfall"
    :kind==="rain"?"Blue, lighter means larger 72-hour total · purple: missing rainfall"
      :"Gold, lighter means steeper slope";
  get("coverage").textContent=(result.tiles.length-result.counts.unassessed)+"/"+result.tiles.length+
    " cells assessable by the demo rule · "+result.counts.both+" meet both demo thresholds";
  const tile=result.tiles.find(t=>t.x+":"+t.y===selected);
  const items=[["Slope",tile.slopeDeg===null?"Missing terrain":tile.slopeDeg.toFixed(1)+"°"],
    ["72-hour rainfall",tile.rainfallMm===null?"Missing rainfall":tile.rainfallMm+" mm"],
    ["Demo result",tile.diagnostic.replaceAll("-"," ")]];
  get("facts").replaceChildren(...items.map(([label,value])=>{
    const div=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
    dt.textContent=label;dd.textContent=value;div.append(dt,dd);return div;
  }));
}
get("controls").addEventListener("submit",e=>e.preventDefault());
get("controls").addEventListener("input",render);
render();
