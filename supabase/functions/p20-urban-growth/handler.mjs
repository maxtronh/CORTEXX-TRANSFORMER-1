import {catalog,comparison} from './growth.mjs';
import {read} from './contract.mjs';
const send=(status,data={error:'unavailable'})=>Response.json(data,{status,headers:{
  'Cache-Control':'private, no-store',...(status===405?{Allow:'GET'}:{})
}});
export function handler(resolve,proxy=false){
  return async req=>{
    if(req.method!=='GET')return send(405);
    const u=new URL(req.url),q=u.searchParams;
    if(!['/api/p20-urban-growth','/p20-urban-growth','/functions/v1/p20-urban-growth'].includes(u.pathname))return send(404);
    const id=q.get('region');
    if(u.search.length>64||(u.search&&(q.size!==1||id===null)))return send(400);
    if(id!==null&&!catalog().regions.includes(id))return send(404);
    try{
      const session=await resolve(req),user=session?.user;
      if(typeof user?.id!=='string'||!user.id.trim()||user.is_anonymous!==false)return send(401);
      if(!proxy)return send(200,id===null?catalog():comparison(id));
      const suffix=id?'?region='+id:'';
      const res=await session.invokeRaw('p20-urban-growth'+suffix,
        AbortSignal.any([req.signal,AbortSignal.timeout(9000)]));
      if(!res.ok)return send([401,403,404,503].includes(res.status)?res.status:502);
      return send(200,await read(res,id));
    }catch{return send(503);}
  };
}
