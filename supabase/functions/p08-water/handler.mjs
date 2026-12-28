import {parse,read,sample} from './contract.mjs';
const reply=(status,data={error:'water_unavailable'})=>Response.json(data,{status,headers:{
  'Cache-Control':'private, no-store',...(status===405?{Allow:'GET'}:{})
}});
export function handler(resolve,proxy=false){
  return async req=>{
    const pair=parse(req);
    if(typeof pair==='number')return reply(pair);
    try{
      const session=await resolve(req),u=session?.user;
      if(typeof u?.id!=='string'||!u.id.trim()||u.is_anonymous!==false)return reply(401);
      if(!proxy)return reply(200,sample(pair));
      const suffix=pair?'?earlier='+pair[0]+'&later='+pair[1]:'';
      const res=await session.invokeRaw('p08-water'+suffix,
        AbortSignal.any([req.signal,AbortSignal.timeout(9000)]));
      if(!res.ok)return reply([401,403,404,503].includes(res.status)?res.status:502);
      return reply(200,await read(res,pair));
    }catch{return reply(503);}
  };
}
