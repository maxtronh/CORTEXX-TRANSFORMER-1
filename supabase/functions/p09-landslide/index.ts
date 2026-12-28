import { catalog, screen } from "./screen.mjs";
Deno.serve((req:Request)=>{
  const reply=(body:unknown,status=200,extra:Record<string,string>={})=>
    Response.json(body,{status,headers:{"Cache-Control":"no-store",...extra}});
  if(req.method!=="GET")return reply({error:"method_not_allowed"},405,{Allow:"GET"});
  const query=new URL(req.url).searchParams;
  if([...query.keys()].some((k)=>k!=="scenario")||query.getAll("scenario").length>1)
    return reply({error:"invalid_query",allowed:["scenario"]},400);
  const scenario=query.get("scenario");
  if(scenario===null)return reply(catalog());
  const result=screen(scenario);
  return result?reply(result):reply({error:"fixture_not_found",cases:catalog().cases},404);
});
