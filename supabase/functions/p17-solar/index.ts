import {catalog,summarize} from "./solar.mjs";
Deno.serve((req:Request)=>{
 const send=(body:unknown,status=200,extra:Record<string,string>={})=>Response.json(body,{status,headers:{"Cache-Control":"no-store",...extra}});
 if(req.method!=="GET")return send({error:"method_not_allowed"},405,{Allow:"GET"});
 const q=new URL(req.url).searchParams;
 if([...q.keys()].some(k=>k!=="window")||q.getAll("window").length>1)return send({error:"invalid_query",allowed:["window"]},400);
 const id=q.get("window");if(id===null)return send(catalog());
 const d=summarize(id);return d?send(d):send({error:"fixture_window_not_found",windows:catalog().windows},404);
});
