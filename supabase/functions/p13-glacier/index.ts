import {catalog,compare} from "./tracks.mjs";
Deno.serve((req:Request)=>{
 const json=(value:unknown,status=200,extra:Record<string,string>={})=>Response.json(value,{status,headers:{"Cache-Control":"no-store",...extra}});
 if(req.method!=="GET")return json({error:"method_not_allowed"},405,{Allow:"GET"});
 const q=new URL(req.url).searchParams;
 if([...q.keys()].some(k=>k!=="pair")||q.getAll("pair").length>1)return json({error:"invalid_query",allowed:["pair"]},400);
 const id=q.get("pair");if(id===null)return json(catalog());
 const d=compare(id);return d?json(d):json({error:"fixture_pair_not_found",pairs:catalog().pairs},404);
});
