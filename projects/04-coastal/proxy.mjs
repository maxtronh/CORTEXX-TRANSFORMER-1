import {route,validate,version} from '../../supabase/functions/p04-coastal/contract.mjs';

// Host-only adapter. No fixture import, public service identity or provider fallback.
export async function coastalRoute(req,getUserClient){
  const send=(body,status=200)=>Response.json({version,...body},{status,headers:{
    'Cache-Control':'private, no-store',...(status===405?{Allow:'GET'}:{})
  }});
  if(!new URL(req.url).pathname.startsWith('/api/p04-coastal/'))return send({error:'unknown_route'},404);
  const r=route(req);
  if(r.error)return send({error:r.error},r.status);
  try{
    const client=await getUserClient(req);
    const auth=await client?.auth.getUser();
    const user=auth?.data?.user;
    if(auth?.error||typeof user?.id!=='string'||!user.id.trim()||user.is_anonymous!==false)
      return send({error:'sign_in_required'},401);
    const {data,error}=await client.functions.invoke('p04-coastal'+r.path+r.search,{
      method:'GET',signal:AbortSignal.any([req.signal,AbortSignal.timeout(12000)])
    });
    if(error){
      const code=error.context?.status;
      return send({error:'coastal_unavailable'},[400,401,403,404,405,422,503].includes(code)?code:502);
    }
    return send(validate(data,r.from??undefined,r.to??undefined));
  }catch{return send({error:'coastal_unavailable'},502);}
}
