import {parseRoute,catalog,validateExtent} from '../../supabase/functions/p03-flood/contract.mjs';

// Shared host only. No fixture import or local fallback.
export async function floodRoute(request,getUserClient){
  const send=(body,status=200)=>Response.json(body,{status,headers:{
    'Cache-Control':'private, no-store',...(status===405?{Allow:'GET'}:{})
  }});
  if(!new URL(request.url).pathname.startsWith('/api/p03-flood/'))
    return send({error:'unknown_route'},404);
  const route=parseRoute(request);
  if(route.error)return send({error:route.error},route.status);
  try{
    const client=await getUserClient(request);
    const result=await client?.auth.getUser();
    const user=result?.data?.user;
    if(result?.error||!user?.id||user.is_anonymous!==false)return send({error:'sign_in_required'},401);
    const {data,error}=await client.functions.invoke('p03-flood'+route.path+route.search,{
      method:'GET',signal:AbortSignal.any([request.signal,AbortSignal.timeout(12000)])
    });
    if(error){
      const status=error.context?.status;
      return send({error:'flood_unavailable'},[400,401,403,404,405,503].includes(status)?status:502);
    }
    if(route.path==='/events')catalog(data);
    else validateExtent(data,route.id);
    return send(data);
  }catch{return send({error:'flood_unavailable'},502);}
}
