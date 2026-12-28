import {catalog,summary} from "./forest.mjs";
Deno.serve((req:Request)=>{
 const json=(body:unknown,status=200,extra:Record<string,string>={})=>Response.json(body,{status,headers:{"Cache-Control":"no-store",...extra}});
 if(req.method!=="GET")return json({error:"method_not_allowed"},405,{Allow:"GET"});
 const q=new URL(req.url).searchParams;
 if([...q.keys()].some(k=>k!=="stratum")||q.getAll("stratum").length>1)return json({error:"invalid_query",allowed:["stratum"]},400);
 const id=q.get("stratum");if(id===null)return json(catalog());
 const d=summary(id);return d?json(d):json({error:"fixture_stratum_not_found",strata:catalog().strata},404);
});
