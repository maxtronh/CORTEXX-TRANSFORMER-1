import {event,extent} from './demo.mjs';
const reply=(body,status=200,headers={})=>Response.json(body,{status,headers:{
 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers
}});
export function handleFlood(request) {
 if(request.method!=='GET') return reply({error:'Method not allowed'},405,{Allow:'GET'});
 const u=new URL(request.url);
 const path=u.pathname.replace(/^\/(?:functions\/v1\/)?p03-flood(?=\/|$)/,'');
 if(path==='/events') return reply({events:[{...event,acquisitions:event.acquisitions.map(({id,acquiredAt})=>({id,acquiredAt}))}]});
 if(path!=='/extent') return reply({error:'Unknown route'},404);
 if(u.search.length>200 || u.searchParams.getAll('event').length!==1 ||
    u.searchParams.getAll('acquisition').length!==1) return reply({error:'Specify one event and scene'},400);
 const scene=event.acquisitions.find(row=>row.id===u.searchParams.get('acquisition'));
 if(u.searchParams.get('event')!==event.id || !scene) return reply({error:'Unknown scene'},404);
 return reply(extent(scene));
}
