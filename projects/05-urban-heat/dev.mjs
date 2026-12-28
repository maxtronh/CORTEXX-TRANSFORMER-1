// Loopback synthetic harness only. Never mount this server in the shared host.
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {buildHandler} from '../../supabase/functions/p05-urban-heat/handler.mjs';
import {heatRoute} from './proxy.mjs';
import {limit} from './src/urban_heat_intelligence/static/heat-contract.mjs';

export function fixtureClient(scenario){
  const user={id:'offline',is_anonymous:false};
  return {
    auth:{getUser:()=>({data:{user:scenario==='denied'?null:user}})},
    functions:{async invoke(name,options){
      if(name!=='p05-urban-heat/summarize'||scenario==='failure')return {error:{context:{status:503}}};
      const req=new Request('http://127.0.0.1/functions/v1/'+name,{
        method:options.method,signal:options.signal,headers:{'Content-Type':'application/json'},
        body:JSON.stringify(options.body)
      });
      const r=await buildHandler(()=>user)(req);
      return r.ok?{data:await r.json()}:{error:{context:{status:r.status}}};
    }}
  };
}
export async function loadBundle(file){
  if((await stat(file)).size>limit)throw Error('Oversize bundle');
  return JSON.parse(await readFile(file,'utf8'));
}
export function preview(bundle,test=false){
  return createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://127.0.0.1');
      if(url.pathname.startsWith('/api/')){
        const scenario=test?req.headers['x-test-case']:null;
        const result=await heatRoute(new Request(url,{method:req.method}),()=>fixtureClient(scenario),bundle);
        res.writeHead(result.status,Object.fromEntries(result.headers));
        return res.end(Buffer.from(await result.arrayBuffer()));
      }
      const name=url.pathname==='/'?'heat-map.html':url.pathname.replace(/^\/(?:static\/)?/,'');
      if(!['heat-map.html','heat-map.mjs','heat-contract.mjs'].includes(name)||req.method!=='GET'){
        res.writeHead(404);return res.end();
      }
      let text=await readFile(new URL('./src/urban_heat_intelligence/static/'+name,import.meta.url),'utf8');
      if(url.pathname==='/')text=text.replace('<html ','<html data-preview="synthetic" ');
      const type=name.endsWith('.html')?'text/html':'text/javascript';
      res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store'});
      res.end(text);
    }catch{res.writeHead(400);res.end();}
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const test=process.argv[3]==='--test-loopback';
  const server=preview(await loadBundle(process.argv[2]),test);
  server.listen(test?0:8055,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port));
}
