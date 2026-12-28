// Code-only Edge contract. It does not fetch data, execute Python, or persist input.
const LIMIT=750000;
const respond=(data:unknown,status=200)=>Response.json(data,{status,headers:{
  "Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
}});
async function readBounded(req:Request){
 const reader=req.body?.getReader();
 if(!reader)throw Error("Missing input");
 const decoder=new TextDecoder("utf-8",{fatal:true});
 let total=0,body="";
 try{
   for(;;){
     const {done,value}=await reader.read();
     if(done)break;
     total+=value.byteLength;
     if(total>LIMIT)throw new RangeError("size");
     body+=decoder.decode(value,{stream:true});
   }
   return JSON.parse(body+decoder.decode());
 } finally {await reader.cancel().catch(()=>{});}
}
Deno.serve(async req=>{
 const route=new URL(req.url).pathname.replace(/^\/(?:functions\/v1\/)?p05-urban-heat(?=\/|$)/,"");
 if(req.method!=="POST")return respond({error:"Method not allowed"},405);
 if(route!=="/summarize")return respond({error:"Unknown route"},404);
 if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return respond({error:"Use JSON"},415);
 try{
   const p=await readBounded(req);
   if(p?.version!==1||p.data_mode!=="synthetic_fixture"||!Array.isArray(p.cells)||
      !p.cells.length||p.cells.length>2500)return respond({error:"Invalid synthetic export"},422);
   const ids=new Set<string>();
   let sumSurface=0,sumAnomaly=0,hotspots=0;
   for(const c of p.cells){
     if(!c || typeof c.id!=="string" || !c.id || ids.has(c.id) ||
       !Number.isFinite(c.mean_lst_c) || !Number.isFinite(c.mean_uhi_delta_c) ||
       typeof c.hotspot!=="boolean")return respond({error:"Invalid cell"},422);
     ids.add(c.id);sumSurface+=c.mean_lst_c;sumAnomaly+=c.mean_uhi_delta_c;
     if(c.hotspot)hotspots++;
   }
   if(!Number.isFinite(sumSurface)||!Number.isFinite(sumAnomaly))return respond({error:"Invalid totals"},422);
   return respond({data_mode:"synthetic_fixture",cells:ids.size,hotspots,
     mean_of_cell_means_lst_c:sumSurface/ids.size,mean_of_cell_means_uhi_delta_c:sumAnomaly/ids.size,
     aggregation:"Unweighted means of synthetic cell means; no area weighting or validation"});
 }catch(e){return respond({error:e instanceof RangeError?"Payload limit exceeded":"Invalid JSON"},e instanceof RangeError?413:400);}
});
