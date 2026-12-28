import {catalog,snapshot} from "./los.mjs";
Deno.serve((req:Request)=>{
 const json=(body:unknown,status=200,extra:Record<string,string>={})=>Response.json(body,{status,headers:{"Cache-Control":"no-store",...extra}});
 if(req.method!=="GET")return json({error:"method_not_allowed"},405,{Allow:"GET"});
 const q=new URL(req.url).searchParams;if(!q.size)return json(catalog());
 if([...q.keys()].some(k=>k!=="track"&&k!=="date")||q.getAll("track").length!==1||q.getAll("date").length!==1)
   return json({error:"expected_track_and_date"},400);
 const d=snapshot(q.get("track"),q.get("date"));
 return d?json(d):json({error:"fixture_not_found",catalog:catalog()},404);
});
