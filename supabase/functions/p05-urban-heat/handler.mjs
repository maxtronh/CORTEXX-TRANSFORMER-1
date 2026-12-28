import {readBounded,summarize} from '../../../projects/05-urban-heat/src/urban_heat_intelligence/static/heat-contract.mjs';
export function reply(body,status=200,allow='POST'){
  return Response.json(body,{status,headers:{'Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff',...(status===405?{Allow:allow}:{})}});
}
export function buildHandler(authorize){
  return async request=>{
    const url=new URL(request.url);
    const path=url.pathname.replace(/^\/(?:functions\/v1\/)?p05-urban-heat(?=\/|$)/,'');
    if(path!=='/summarize')return reply({error:'unknown_route'},404);
    if(request.method!=='POST')return reply({error:'method_not_allowed'},405);
    if(url.search)return reply({error:'invalid_query'},400);
    try{
      const user=await authorize?.(request);
      if(typeof user?.id!=='string'||!user.id.trim()||user.is_anonymous!==false)
        return reply({error:'sign_in_required'},401);
    }catch{return reply({error:'auth_unavailable'},503);}
    if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')
      return reply({error:'expected_json'},415);
    let packet;
    try{packet=await readBounded(request);}
    catch(e){return e instanceof RangeError?reply({error:'size_limit'},413):reply({error:'invalid_json'},400);}
    try{return reply(summarize(packet));}
    catch{return reply({error:'invalid_synthetic_export'},422);}
  };
}
