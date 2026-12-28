// Hypothetical XCH4 scenes in ppb, not EMIT data or an EMIT product schema.
export const meta=Object.freeze({schema:"p11-methane/column-demo-v1",synthetic:true,
  variable:"Synthetic column-averaged methane (XCH4)",unit:"ppb",backgroundMinPixels:4,
  minGroupPixels:3,demoThresholdPpb:22,width:7,height:5});
const scenes={
  contrast:{dateUtc:"2025-02-03T08:15:00Z",background:[1870,1869,1871,1873,1872],
    values:[12,12,10,12,16,19,16,11,8,14,23,34,48,32,10,6,15,21,53,68,40,9,9,12,25,33,24,18,11,13,13,14,17,12,10], masked:[9,26]},
  sparse:{dateUtc:"2025-02-09T08:18:00Z",background:[1870,null,1873,null,1872],
    values:[9,7,7,12,19,14,9,7,10,15,23,30,22,9,9,10,18,22,38,25,12,8,8,18,22,24,14,9,7,11,11,12,8,10,7], masked:[3,4,5,12,18,23,26]},
};
export function catalog(){return {...meta,scenes:Object.keys(scenes)};}
function median(values){
  const sorted=[...values].sort((a,b)=>a-b), n=sorted.length;
  return n%2?sorted[(n-1)/2]:(sorted[n/2-1]+sorted[n/2])/2;
}
export function analyze(id){
  if(!Object.hasOwn(scenes,id))return null;
  const scene=scenes[id];
  const usable=scene.background.filter((v)=>v!==null);
  const backgroundPpb=usable.length<meta.backgroundMinPixels?null:median(usable);
  const tiles=scene.values.map((offset,k)=>{
    const masked=scene.masked.includes(k);
    const columnPpb=masked?null:1860+offset;
    const deltaPpb=columnPpb===null||backgroundPpb===null?null:columnPpb-backgroundPpb;
    return {k,x:k%meta.width,y:Math.floor(k/meta.width),masked,columnPpb,deltaPpb,group:null};
  });
  const seen=new Set(), groups=[];
  for(const tile of tiles){
    if(seen.has(tile.k)||tile.deltaPpb===null||tile.deltaPpb<meta.demoThresholdPpb)continue;
    const connected=[tile];seen.add(tile.k);
    for(let i=0;i<connected.length;i++){
      const a=connected[i];
      for(const [x,y] of [[a.x-1,a.y],[a.x+1,a.y],[a.x,a.y-1],[a.x,a.y+1]]){
        if(x<0||x>=meta.width||y<0||y>=meta.height)continue;
        const b=tiles[y*meta.width+x];
        if(seen.has(b.k)||b.deltaPpb===null||b.deltaPpb<meta.demoThresholdPpb)continue;
        seen.add(b.k);connected.push(b);
      }
    }
    if(connected.length<meta.minGroupPixels)continue;
    const id="G"+(groups.length+1);
    for(const t of connected)t.group=id;
    groups.push({id,pixels:connected.length,peakDeltaPpb:Math.max(...connected.map(t=>t.deltaPpb))});
  }
  return {...meta,id,dateUtc:scene.dateUtc,backgroundSamplesPpb:scene.background.slice(),backgroundPpb,usableBackgroundCount:usable.length,
    validPixels:tiles.filter(t=>!t.masked).length,tiles,groups};
}
