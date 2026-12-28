import { analyze,catalog } from "./column.mjs";
Deno.serve((req:Request)=>{
 const send=(body:unknown,status=200,extra:Record<string,string>={})=>Response.json(body,{status,headers:{"Cache-Control":"no-store",...extra}});
 if(req.method!=="GET")return send({error:"method_not_allowed"},405,{Allow:"GET"});
 const q=new URL(req.url).searchParams;
 if([...q.keys()].some(k=>k!=="scene")||q.getAll("scene").length>1)
   return send({error:"invalid_query",allowed:["scene"]},400);
 const id=q.get("scene");
 if(id===null)return send(catalog());
 const result=analyze(id);
 return result?send(result):send({error:"fixture_not_found",scenes:catalog().scenes},404);
});
