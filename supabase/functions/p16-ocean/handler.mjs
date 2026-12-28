import {catalog,series} from './level.mjs';
import {read} from './contract.mjs';
const send=(status,data={error:'unavailable'})=>Response.json(data,{status,headers:{
  'Cache-Control':'private, no-store',...(status===405?{Allow:'GET'}:{})
}});
export function handler(resolve,proxy=false){
  return async req=>{
    if(req.method!=='GET')return send(405);
    const u=new URL(req.url),q=u.searchParams;
    if(!['/api/p16-ocean','/p16-ocean','/functions/v1/p16-ocean'].includes(u.pathname))return send(404);
    const pair=u.search?[q.get('region'),q.get('date')]:null;
    if(pair){
      if(u.search.length>64||q.size!==2||!pair.every(Boolean))return send(400);
      if(!series(...pair))return send(404);
    }
    try{
      const session=await resolve(req),user=session?.user;
      if(typeof user?.id!=='string'||!user.id.trim()||user.is_anonymous!==false)return send(401);
      if(!proxy)return send(200,pair?series(...pair):catalog());
      const suffix=pair?'?region='+pair[0]+'&date='+pair[1]:'';
      const res=await session.invokeRaw('p16-ocean'+suffix,
        AbortSignal.any([req.signal,AbortSignal.timeout(9000)]));
      if(!res.ok)return send([401,403,404,503].includes(res.status)?res.status:502);
      return send(200,await read(res,pair));
    }catch{return send(503);}
  };
}
