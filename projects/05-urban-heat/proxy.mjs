import {dates,limit,validate,summarize,verifySummary} from './src/urban_heat_intelligence/static/heat-contract.mjs';
import {reply} from '../../supabase/functions/p05-urban-heat/handler.mjs';

// The shell supplies a request-scoped app client and an approved, server-owned
// synthetic bundle. No browser uploads, provider calls or alternate transport.
export async function heatRoute(req,getUserClient,bundle){
  const url=new URL(req.url),q=url.searchParams;
  if(url.pathname!=='/api/p05-urban-heat/map')return reply({error:'unknown_route'},404);
  if(req.method!=='GET')return reply({error:'method_not_allowed'},405,'GET');
  if(url.search.length>80||q.size!==2||!q.has('date')||!q.has('mode'))return reply({error:'invalid_query'},400);
  if(q.get('mode')!=='synthetic'||!dates.includes(q.get('date')))return reply({error:'unavailable'},404);
  try{
    const client=await getUserClient(req);
    const auth=await client?.auth.getUser();
    const user=auth?.data?.user;
    if(auth?.error||typeof user?.id!=='string'||!user.id.trim()||user.is_anonymous!==false)
      return reply({error:'sign_in_required'},401);
    const date=q.get('date');
    const packet=validate(bundle[date],date);
    const {data,error}=await client.functions.invoke('p05-urban-heat/summarize',{
      method:'POST',body:packet,signal:AbortSignal.any([req.signal,AbortSignal.timeout(12000)])
    });
    if(error){
      const code=error.context?.status;
      return reply({error:'summary_failed'},[401,403,422,503].includes(code)?code:502);
    }
    verifySummary(data,summarize(packet,date));
    const result={packet,summary:data};
    if(new TextEncoder().encode(JSON.stringify(result)).length>limit)throw Error();
    return reply(result);
  }catch{return reply({error:'heat_unavailable'},502);}
}
