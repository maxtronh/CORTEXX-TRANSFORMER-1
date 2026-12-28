import {catalog,compare} from "./swath.mjs";
Deno.serve((req:Request)=>{
 const json=(value:unknown,status=200,extra:Record<string,string>={})=>Response.json(value,{status,headers:{"Cache-Control":"no-store",...extra}});
 if(req.method!=="GET")return json({error:"method_not_allowed"},405,{Allow:"GET"});
 const q=new URL(req.url).searchParams;if(!q.size)return json(catalog());
 if([...q.keys()].some(k=>k!=="earlier"&&k!=="later")||q.getAll("earlier").length!==1||q.getAll("later").length!==1)
   return json({error:"expected_earlier_and_later"},400);
 const d=compare(q.get("earlier"),q.get("later"));
 return d?json(d):json({error:"invalid_fixture_pair",frames:catalog().frames},400);
});
