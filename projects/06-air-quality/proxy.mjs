import {route,validate} from '../../supabase/functions/p06-air-quality/contract.mjs';

// Mount only on the shared server. No fixture or service-user fallback.
export async function airRoute(req,getUserClient){
  const send=(data,status=200)=>Response.json(data,{status,headers:{
    'Cache-Control':'private, no-store',...(status===405?{Allow:'GET'}:{})
  }});
  if(new URL(req.url).pathname!=='/api/p06-air-quality')return send({error:'unknown_route'},404);
  const r=route(req);
  if(r.error)return send({error:r.error},r.status);
  try{
    const client=await getUserClient(req);
    const auth=await client?.auth.getUser();
    const user=auth?.data?.user;
    if(auth?.error||typeof user?.id!=='string'||!user.id.trim()||user.is_anonymous!==false)
      return send({error:'sign_in_required'},401);
    const {data,error}=await client.functions.invoke('p06-air-quality'+r.search,{
      method:'GET',signal:AbortSignal.any([req.signal,AbortSignal.timeout(12000)])
    });
    if(error){
      const code=error.context?.status;
      return send({error:'air_unavailable'},[400,401,403,404,503].includes(code)?code:502);
    }
    return send(validate(data,r.date));
  }catch{return send({error:'air_unavailable'},502);}
}
