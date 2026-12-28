import {query,sample,read} from './contract.mjs';

const reply=(status,data={error:'unavailable'})=>Response.json(data,{status,headers:{
  'Cache-Control':'private, no-store',...(status===405?{Allow:'GET'}:{})
}});
const valid=u=>typeof u?.id==='string'&&u.id.trim()&&u.is_anonymous===false;

// resolve returns a verified request-scoped user and optional raw Edge transport.
export function handler(resolve,proxy=false){
  return async req=>{
    const q=query(req);
    if(q.status)return reply(q.status);
    try{
      const session=await resolve(req);
      if(!valid(session?.user))return reply(401);
      if(!proxy)return reply(200,sample(q.id));
      const response=await session.invokeRaw('p07-neo'+q.search,
        AbortSignal.any([req.signal,AbortSignal.timeout(9000)]));
      if(!response.ok)return reply([401,403,404,503].includes(response.status)?response.status:502);
      return reply(200,await read(response,q.id));
    }catch{return reply(503);}
  };
}
