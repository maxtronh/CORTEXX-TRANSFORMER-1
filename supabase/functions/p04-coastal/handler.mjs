import {scenes} from './coast.mjs';
import {compare,envelope,transects,validate,route,version} from './contract.mjs';

function send(body,status=200){
  return Response.json({version,...body},{status,headers:{
    'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
    ...(status===405?{Allow:'GET'}:{})
  }});
}
export function handleCoastal(req){
  const {from,to,error,status}=route(req);
  if(error)return send({error},status);
  try{
    if(!from)return send(validate({...envelope,scenes,transects}));
    const pair=[from,to].map(id=>scenes.find(s=>s.id===id));
    return send(validate({...envelope,scenes:pair,result:compare(...pair)},from,to));
  }catch{return send({error:'invalid_fixture'},500);}
}
export function authenticated(authorize){
  return async req=>{
    if(req.method!=='GET')return send({error:'method_not_allowed'},405);
    try{
      const user=await authorize(req);
      if(typeof user?.id!=='string'||!user.id.trim()||user.is_anonymous!==false)
        return send({error:'sign_in_required'},401);
      return handleCoastal(req);
    }catch{return send({error:'auth_unavailable'},503);}
  };
}
