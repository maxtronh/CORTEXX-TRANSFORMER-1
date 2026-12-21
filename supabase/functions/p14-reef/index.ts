import {catalog,windowFor} from "./heat.mjs";
Deno.serve((req:Request)=>{
 const json=(value:unknown,status=200,extra:Record<string,string>={})=>Response.json(value,{status,headers:{"Cache-Control":"no-store",...extra}});
 if(req.method!=="GET")return json({error:"method_not_allowed"},405,{Allow:"GET"});
 const q=new URL(req.url).searchParams;
 if([...q.keys()].some(k=>k!=="end")||q.getAll("end").length>1)return json({error:"invalid_query",allowed:["end"]},400);
 const end=q.get("end");if(end===null)return json(catalog());
 const d=windowFor(end);return d?json(d):json({error:"fixture_window_not_found",windows:catalog().windows},404);
});
