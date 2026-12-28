import { catalog, compare } from "./telemetry.mjs";
Deno.serve((req:Request)=>{
  const send=(body:unknown,status=200,extra:Record<string,string>={})=>
    Response.json(body,{status,headers:{"Cache-Control":"no-store",...extra}});
  if(req.method!=="GET")return send({error:"method_not_allowed"},405,{Allow:"GET"});
  const q=new URL(req.url).searchParams;
  if(!q.size)return send(catalog());
  if([...q.keys()].some(k=>k!=="first"&&k!=="second")||q.getAll("first").length!==1||q.getAll("second").length!==1)
    return send({error:"expected_two_distinct_run_ids"},400);
  const first=q.get("first")!,second=q.get("second")!;
  const ids=catalog().runs.map(run=>run.run);
  if(!ids.includes(first)||!ids.includes(second))return send({error:"unknown_fixture",ids},404);
  const result=compare(first,second);
  return result?send(result):send({error:"expected_two_distinct_run_ids"},400);
});
