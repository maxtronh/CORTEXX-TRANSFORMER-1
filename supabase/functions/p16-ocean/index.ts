import {catalog,series} from "./level.mjs";
Deno.serve((req:Request)=>{
 const send=(body:unknown,status=200,extra:Record<string,string>={})=>Response.json(body,{status,headers:{"Cache-Control":"no-store",...extra}});
 if(req.method!=="GET")return send({error:"method_not_allowed"},405,{Allow:"GET"});
 const q=new URL(req.url).searchParams;if(!q.size)return send(catalog());
 if([...q.keys()].some(k=>k!=="region"&&k!=="date")||q.getAll("region").length!==1||q.getAll("date").length!==1)
  return send({error:"expected_region_and_date"},400);
 const data=series(q.get("region"),q.get("date"));
 return data?send(data):send({error:"fixture_not_found",catalog:catalog()},404);
});
