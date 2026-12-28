// Two invented land-cover classifications on a shared equal-area grid.
export const meta=Object.freeze({schema:"p20-urban-growth/change-v1",synthetic:true,
 years:Object.freeze([2018,2024]),cellMetres:100,width:8,height:6,lightUnit:"mock relative index (0–100)"});
const before=["oovooooo","ovvvbboo","oovbbboo","oobbbboo","oobboowo","ooo?owwo"];
const after =["obvobooo","obvbbboo","ovbbbbbo","oobbb?bo","oobbobwo","ooo?bwwo"];
const labels={o:"other",b:"built",v:"vegetation",w:"water","?":"unknown"};
const weights={other:11,built:42,vegetation:6,water:3,unknown:0};
const cellHa=meta.cellMetres**2/10000;
export function catalog(){return {...meta,regions:["all","north","south"]};}
function classOf(grid,x,y){return labels[grid[y][x]];}
function lights(land,x,y,latest){
 if(land==="unknown"||(latest&&x===4&&y===1))return null;
 // Intentionally includes growth in lights at some unchanged locations.
 return Math.min(100,weights[land]+((x*7+y*3)%18)+(latest?((x+2*y)%5)*5:0));
}
export function comparison(region){
 if(!catalog().regions.includes(region))return null;
 const input=[];
 for(let y=0;y<meta.height;y++)for(let x=0;x<meta.width;x++){
   if(region==='north'&&y>=3||region==='south'&&y<3)continue;
   const a=classOf(before,x,y),b=classOf(after,x,y);
   input.push({x,y,before:a,after:b,lightsBefore:lights(a,x,y,false),lightsAfter:lights(b,x,y,true)});
 }
 return aggregate(region,input);
}

// Canonical row-major order ensures unique cells and complete regional coverage.
export function aggregate(region,input){
 if(!catalog().regions.includes(region)||!Array.isArray(input)||
    input.length!==(region==='all'?48:24))throw RangeError();
 const counts={ "new-built":0,"built-loss":0,"persistent-built":0,"non-built":0,"excluded":0 };
 const conversions={other:0,vegetation:0,water:0};
 const cells=Array.from(input,(p,i)=>{
  const {x,y,before:a,after:b,lightsBefore,lightsAfter}=p;
  if(x!==i%8||y!==Math.floor(i/8)+(region==='south'?3:0))throw RangeError();
  if(![a,b].every(v=>Object.values(labels).includes(v)))throw RangeError();
  for(const light of [lightsBefore,lightsAfter])
    if(light!==null&&(!Number.isFinite(light)||light<0||light>100))throw RangeError();
  const transition=a==="unknown"||b==="unknown"?"excluded":
   a==="built"?(b==="built"?"persistent-built":"built-loss"):(b==="built"?"new-built":"non-built");
  if(transition==="new-built")conversions[a]+=cellHa;
  counts[transition]++;
  return {x,y,before:a,after:b,transition,lightsBefore,lightsAfter};
 });
 return {...meta,region,cells,changeHa:{
   gained:counts["new-built"]*cellHa,lost:counts["built-loss"]*cellHa,net:(counts["new-built"]-counts["built-loss"])*cellHa,
   persistent:counts["persistent-built"]*cellHa,comparable:(cells.length-counts.excluded)*cellHa,
   excluded:counts.excluded*cellHa,convertedFrom:conversions}};
}
