import {catalog,analyze} from './column.mjs';
import {read} from './contract.mjs';
const send=(status,data={error:'unavailable'})=>Response.json(data,{status,headers:{
  'Cache-Control':'private, no-store',...(status===405?{Allow:'GET'}:{})
}});
export function handler(resolve,proxy=false){
  return async req=>{
    if(req.method!=='GET')return send(405);
    const u=new URL(req.url),q=u.searchParams;
    if(!['/api/p11-methane','/p11-methane','/functions/v1/p11-methane'].includes(u.pathname))return send(404);
    const id=q.get('scene');
    if(u.search.length>64||(u.search&&(q.size!==1||id===null)))return send(400);
    if(id!==null&&!catalog().scenes.includes(id))return send(404);
    try{
      const session=await resolve(req),user=session?.user;
      if(typeof user?.id!=='string'||!user.id.trim()||user.is_anonymous!==false)return send(401);
      if(!proxy)return send(200,id===null?catalog():analyze(id));
      const suffix=id?'?scene='+id:'';
      const res=await session.invokeRaw('p11-methane'+suffix,
        AbortSignal.any([req.signal,AbortSignal.timeout(9000)]));
      if(!res.ok)return send([401,403,404,503].includes(res.status)?res.status:502);
      return send(200,await read(res,id));
    }catch{return send(503);}
  };
}
