import {catalog,screen} from './screen.mjs';
import {read} from './contract.mjs';
const reply=(status,data={error:'unavailable'})=>Response.json(data,{status,headers:{
  'Cache-Control':'private, no-store',...(status===405?{Allow:'GET'}:{})
}});
export function handler(resolve,proxy=false){
  return async req=>{
    if(req.method!=='GET')return reply(405);
    const u=new URL(req.url),q=u.searchParams,id=q.get('scenario');
    if(!['/api/p09-landslide','/p09-landslide','/functions/v1/p09-landslide'].includes(u.pathname))return reply(404);
    if(u.search.length>64||(u.search&&(q.size!==1||id===null)))return reply(400);
    if(id!==null&&!catalog().cases.includes(id))return reply(404);
    try{
      const session=await resolve(req),user=session?.user;
      if(typeof user?.id!=='string'||!user.id.trim()||user.is_anonymous!==false)return reply(401);
      if(!proxy)return reply(200,id===null?catalog():screen(id));
      const res=await session.invokeRaw('p09-landslide'+(id?'?scenario='+id:''),
        AbortSignal.any([req.signal,AbortSignal.timeout(9000)]));
      if(!res.ok)return reply([401,403,404,503].includes(res.status)?res.status:502);
      return reply(200,await read(res,id));
    }catch{return reply(503);}
  };
}
