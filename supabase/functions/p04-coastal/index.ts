import {scenes,compare} from './coast.mjs';
const out=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
Deno.serve(req=>{
 if(req.method!=='GET') return out({error:'Method not allowed'},405);
 const u=new URL(req.url);
 const path=u.pathname.replace(/^\/(?:functions\/v1\/)?p04-coastal(?=\/|$)/,'');
 if(path==='/scenes') return out({synthetic:true,scenes});
 if(path!=='/comparison') return out({error:'Unknown route'},404);
 if(u.search.length>100 || u.searchParams.getAll('from').length!==1 || u.searchParams.getAll('to').length!==1) return out({error:'Supply one from and one to scene'},400);
 const a=scenes.find(row=>row.id===u.searchParams.get('from'));
 const b=scenes.find(row=>row.id===u.searchParams.get('to'));
 if(!a||!b) return out({error:'Scene not found'},404);
 const result=compare(a,b);
 return result?out(result):out({error:'Use different scenes'},422);
});
