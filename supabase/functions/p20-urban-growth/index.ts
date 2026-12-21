import {catalog,comparison} from "./growth.mjs";
Deno.serve((req:Request)=>{
 const json=(body:unknown,status=200,extra:Record<string,string>={})=>Response.json(body,{status,headers:{"Cache-Control":"no-store",...extra}});
 if(req.method!=="GET")return json({error:"method_not_allowed"},405,{Allow:"GET"});
 const q=new URL(req.url).searchParams;
 if([...q.keys()].some(k=>k!=="region")||q.getAll("region").length>1)return json({error:"invalid_query",allowed:["region"]},400);
 const region=q.get("region");if(region===null)return json(catalog());
 const data=comparison(region);return data?json(data):json({error:"fixture_region_not_found",regions:catalog().regions},404);
});
