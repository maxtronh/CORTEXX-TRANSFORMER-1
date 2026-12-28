import {event,extent} from './demo.mjs';
import {parseRoute,catalog,validateExtent} from './contract.mjs';

export function reply(body,status=200){
  return Response.json(body,{status,headers:{
    'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
    ...(status===405?{Allow:'GET'}:{})
  }});
}
// Only the isolated, synthetic loopback preview calls this directly.
export function handleFlood(request){
  const route=parseRoute(request);
  if(route.error)return reply({error:route.error},route.status);
  try{
    if(route.path==='/events'){
      const body={dataMode:'synthetic',events:[{...event,
        acquisitions:event.acquisitions.map(({id,acquiredAt})=>({id,acquiredAt}))}]};
      catalog(body);
      return reply(body);
    }
    const scene=event.acquisitions.find(row=>row.id===route.id);
    return reply(validateExtent(extent(scene),route.id));
  }catch{return reply({error:'invalid_fixture'},500);}
}
export function protectedFlood(authorize){
  return async request=>{
    if(request.method!=='GET')return reply({error:'method_not_allowed'},405);
    try{
      const user=await authorize(request);
      if(typeof user?.id!=='string'||!user.id.trim()||user.is_anonymous!==false)
        return reply({error:'sign_in_required'},401);
      return handleFlood(request);
    }catch{return reply({error:'auth_unavailable'},503);}
  };
}
