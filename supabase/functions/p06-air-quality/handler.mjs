import {catalog,route,validate} from './contract.mjs';
import {selectDay} from './model.mjs';
export function reply(body,status=200){
  return Response.json(body,{status,headers:{'Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff',...(status===405?{Allow:'GET'}:{})}});
}
export function buildHandler(authorize){
  return async req=>{
    const r=route(req);
    if(r.error)return reply({error:r.error},r.status);
    try{
      const user=await authorize?.(req);
      if(typeof user?.id!=='string'||!user.id.trim()||user.is_anonymous!==false)
        return reply({error:'sign_in_required'},401);
    }catch{return reply({error:'auth_unavailable'},503);}
    try{return reply(validate(r.date===null?catalog:selectDay(r.date),r.date));}
    catch{return reply({error:'invalid_fixture'},500);}
  };
}
