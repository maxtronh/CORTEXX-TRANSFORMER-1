import { catalog, compare } from "../../../supabase/functions/p10-space-telemetry/telemetry.mjs";
const get=(id)=>document.getElementById(id), ns="http://www.w3.org/2000/svg";
for(const {run} of catalog().runs) {
  get("a").add(new Option(run,run));
  get("b").add(new Option(run,run));
}
get("b").value="B";
function render(){
  const data=compare(get("a").value,get("b").value), rack=get("rack"), rows=get("rows");
  rack.replaceChildren();rows.replaceChildren();get("window").textContent="";
  if(!data){get("summary").textContent="Pick two different runs.";return;}
  const angle=get("angle").valueAsNumber*Math.PI/180;
  function project(x,y,z){
    x-=1;y-=.5;
    const u=x*Math.cos(angle)-y*Math.sin(angle),v=x*Math.sin(angle)+y*Math.cos(angle);
    return [380+u*145,238+v*56-z*125,v];
  }
  function shape(tag,attrs,label){
    const el=document.createElementNS(ns,tag);
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));
    if(label)el.textContent=label;
    rack.append(el);
  }
  function polygon(points,fill){
    shape("polygon",{points:points.map(p=>p.slice(0,2).join(",")).join(" "),fill,stroke:"#7890a8","stroke-width":1});
  }
  for(const z of [0,1])polygon([[-.45,-.42],[2.45,-.42],[2.45,1.42],[-.45,1.42]]
    .map(([x,y])=>project(x,y,z)),"#263e56");
  const delta=(value)=>value===null?"—":((value>0 && Math.abs(value)>=.005)?"+":"")+((Math.abs(value)<.005?0:value).toFixed(2));
  const raw=(r)=>r.raw===null?"Missing":r.raw.toFixed(2)+(r.unit==="K"?" K":" °C")+" ("+r.status+")";
  const sorted=[...data.channels].sort((a,b)=>project(b.x,b.y,b.z)[2]-project(a.x,a.y,a.z)[2]);
  for(const c of sorted){
    const [x,y]=project(c.x,c.y,c.z);
    const d=c.deltaC;
    const fill=d===null?"#9698a2":d>=.005?"#ffc082":d<=-.005?"#90cbff":"#8beed6";
    shape("ellipse",{cx:x,cy:y,rx:24,ry:13,fill,stroke:"#122133","stroke-width":2});
    shape("text",{x,y:y+4,"text-anchor":"middle",fill:"#101723","font-size":12},c.id);
  }
  for(const c of data.channels){
    const tr=document.createElement("tr");
    for(const v of [c.id,raw(c.left),raw(c.right),delta(c.deltaC)]){
      const td=document.createElement("td"); td.textContent=v;tr.append(td);
    }
    rows.append(tr);
  }
  get("summary").textContent=data.pairCount+"/"+data.totalChannels+" paired channels · mean change "+
    (data.pairedMeanDeltaC===null?"unavailable":delta(data.pairedMeanDeltaC)+" °C");
  get("window").textContent="First run starts "+data.firstStartUtc+" · second run starts "+data.secondStartUtc;
}
get("controls").addEventListener("submit",e=>e.preventDefault());
get("controls").addEventListener("input",render);
render();
