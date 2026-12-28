import {catalog,selectMonth} from "./marine.mjs";
Deno.serve((req:Request)=>{
 const json=(value:unknown,status=200,extra:Record<string,string>={})=>Response.json(value,{status,headers:{"Cache-Control":"no-store",...extra}});
 if(req.method!=="GET")return json({error:"method_not_allowed"},405,{Allow:"GET"});
 const q=new URL(req.url).searchParams;
 if([...q.keys()].some(k=>k!=="month")||q.getAll("month").length>1)return json({error:"invalid_query",allowed:["month"]},400);
 const month=q.get("month");if(month===null)return json(catalog());
 const d=selectMonth(month);return d?json(d):json({error:"fixture_month_not_found",months:catalog().months},404);
});
