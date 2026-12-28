import {catalog,selectMonth} from "../../../supabase/functions/p12-marine/marine.mjs";
const get=id=>document.getElementById(id),cfg=catalog(),ns="http://www.w3.org/2000/svg";
for(const m of cfg.months)get("month").add(new Option(m,m));
for(const t of selectMonth(cfg.months[0]).tiles.filter(t=>!t.land))
  get("tile").add(new Option((t.x+1)+", "+(t.y+1),String(t.id)));
const num=(v,d=2)=>v===null?"Unavailable":v.toFixed(d);
function render(){
  const d=selectMonth(get("month").value),metric=get("metric").value,angle=get("angle").valueAsNumber*Math.PI/180;
  const selected=Number(get("tile").value),plot=get("plot"),faces=[];
  function point(x,y,z){
    x-=(cfg.width-1)/2;y-=(cfg.height-1)/2;
    const p=x*Math.cos(angle)-y*Math.sin(angle),q=x*Math.sin(angle)+y*Math.cos(angle);
    const depth=.75*q+.6*z, scale=74*14/(14+depth);
    return [390+p*scale,242+(.60*q-.80*z)*scale,depth];
  }
  function face(points,fill,outline){
    const vertices=points.map(p=>point(...p));
    faces.push({vertices,fill,outline,depth:vertices.reduce((a,v)=>a+v[2],0)/vertices.length});
  }
  function square(x,y,z){return [[x-.465,y-.465,z],[x+.465,y-.465,z],[x+.465,y+.465,z],[x-.465,y+.465,z]];}
  for(const t of d.tiles){
    const value=t[metric],z=value===null?0:metric==="chlorophyll"?value*1.4:
      metric==="sst"?(value-22)/4:(value-1)*1.9;
    const fill=t.land?"#847658":value===null?"#7c8594":metric==="chlorophyll"?"#65ddbc":
      metric==="sst"?"#ffc387":value<1?"#9bbfff":"#73edcb";
    const top=square(t.x,t.y,z),base=square(t.x,t.y,0);
    if(z!==0)for(let i=0;i<4;i++){
      const j=(i+1)%4;
      face([base[i],base[j],top[j],top[i]],i%2?"#33687a":"#254958","#244052");
    }
    face(top,fill,t.id===selected?"white":"#203549");
  }
  plot.replaceChildren(...faces.sort((a,b)=>b.depth-a.depth).map(f=>{
    const el=document.createElementNS(ns,"polygon");
    el.setAttribute("points",f.vertices.map(p=>p.slice(0,2).join(",")).join(" "));
    el.setAttribute("fill",f.fill);el.setAttribute("stroke",f.outline);return el;
  }));
  const r=d.summary,m=d.tiles[selected];
  get("legend").textContent=(metric==="ratio"?"Blue: below baseline · teal: at or above baseline":
    metric==="chlorophyll"?"Teal: chlorophyll-a":"Orange: sea-surface temperature (height measured relative to 22°C)")+
    " · grey: unavailable · tan: land";
  get("coverage").textContent=r.waterPixels+" water tiles · "+r.chlorophyllValid+" chlorophyll · "+r.sstValid+
    " temperature · "+r.ratioValid+" with seasonal comparison";
  get("detail").textContent="Chlorophyll "+num(m.chlorophyll)+" mg/m³ · SST "+num(m.sst,1)+" °C · seasonal ratio "+
    num(m.ratio)+" · baseline samples "+m.baselineCount+"/"+d.minYears;
  get("paired").textContent=r.pairedPixels+" common tiles · chlorophyll "+num(r.pairedMeanChlorophyll)+
    " mg/m³ · SST "+num(r.pairedMeanSst,1)+" °C";
}
get("controls").addEventListener("submit",e=>e.preventDefault());
get("controls").addEventListener("input",render);render();
