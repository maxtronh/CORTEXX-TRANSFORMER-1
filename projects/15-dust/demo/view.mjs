import {catalog,compare} from "../../../supabase/functions/p15-dust/swath.mjs";
const cfg=catalog(),get=id=>document.getElementById(id),ns="http://www.w3.org/2000/svg";
for(const f of cfg.frames){get("earlier").add(new Option(f.utc,f.id));get("later").add(new Option(f.utc,f.id));}
get("later").value="b";
function render(){
 const d=compare(get("earlier").value,get("later").value),g=get("plot");g.replaceChildren();
 if(!d){get("shift").textContent="Choose two distinct frames in time order.";get("wind").textContent="";return;}
 const f=d[get("shown").value],a=get("angle").valueAsNumber*Math.PI/180,queue=[];
 function point(x,y,z){
   x-=3;y-=2;const u=x*Math.cos(a)-y*Math.sin(a),v=x*Math.sin(a)+y*Math.cos(a);
   const depth=.76*v+.65*z,scale=73*15/(15+depth);
   return [390+u*scale,235+(.61*v-.79*z)*scale,depth];
 }
 function face(vs,fill){
   const points=vs.map(p=>point(...p));queue.push({points,fill,depth:points.reduce((sum,p)=>sum+p[2],0)/points.length});
 }
 function quad(x,y,z){return [[x-.46,y-.46,z],[x+.46,y-.46,z],[x+.46,y+.46,z],[x-.46,y+.46,z]];}
 for(const {x,y,aod} of f.pixels){
   const base=quad(x,y,0),top=quad(x,y,aod===null?0:1.45*aod);
   if(aod!==null)for(let i=0;i<4;i++){const j=(i+1)%4;face([base[i],base[j],top[j],top[i]],i%2?"#904f35":"#744431");}
   face(top,aod===null?"#9297a2":"hsl("+(24+24*aod)+" 82% "+(40+35*aod)+"%)");
 }
 for(const {points,fill} of queue.sort((a,b)=>b.depth-a.depth)){
   const p=document.createElementNS(ns,"polygon");p.setAttribute("points",points.map(p=>p.slice(0,2).join(",")).join(" "));
   p.setAttribute("fill",fill);p.setAttribute("stroke","#24384b");g.append(p);
 }
 const signed=(n,positive,negative)=>Math.abs(n).toFixed(1)+" km "+(n>=0?positive:negative);
 get("shift").textContent=d.sharedCount+"/"+(d.rows*d.cols)+" shared valid pixels · "+
   (d.shift?signed(d.shift.eastKm,"east","west")+" and "+signed(d.shift.northKm,"north","south"):"shift withheld (coverage or signal insufficient)");
 get("wind").textContent=f.utc+" · "+(f.wind?f.wind.east+" m/s east; "+f.wind.north+" m/s north":"no wind fixture");
}
get("controls").addEventListener("submit",e=>e.preventDefault());get("controls").addEventListener("input",render);render();
