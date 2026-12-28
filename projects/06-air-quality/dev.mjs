// Local synthetic harness only. No external requests or identity provider.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {airRoute} from './proxy.mjs';
import {buildHandler} from '../../supabase/functions/p06-air-quality/handler.mjs';
import {readBounded,buildDay} from '../../supabase/functions/p06-air-quality/contract.mjs';

export function mockClient(test){
  const user={id:'fixture',is_anonymous:false};
  return {
    auth:{getUser:()=>({data:{user:test==='denied'?null:user}})},
    functions:{async invoke(name,options){
      if(test==='failure')return {error:{context:{status:503}}};
      if(test==='empty')return {data:{}};
      const req=new Request('http://127.0.0.1/functions/v1/'+name,options);
      const response=await buildHandler(()=>user)(req);
      if(!response.ok)return {error:{context:{status:response.status}}};
      const data=await readBounded(response);
      if(data.cells&&test==='units')data.metrics.aod.unit='invalid';
      if(data.cells&&(test==='zero'||test==='missing')){
        const value=test==='zero'?0:null;
        for(const c of data.cells){c.aod=value;c.qa=value===null?'screened':'usable';}
        for(const m of data.monitors)m.pm25=value;
        return {data:buildDay(data.date,data.cells,data.monitors)};
      }
      return {data};
    }}
  };
}
const files=new Map([['/','demo/index.html'],['/hosted','demo/index.html'],
  ['/view.mjs','demo/view.mjs'],['/contract.mjs','../../supabase/functions/p06-air-quality/contract.mjs']]);
export function preview(test=false){
  return createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://127.0.0.1');
      if(url.pathname.startsWith('/api/')){
        const scenario=test?req.headers['x-test-case']:null;
        const r=await airRoute(new Request(url,{method:req.method}),()=>mockClient(scenario));
        res.writeHead(r.status,Object.fromEntries(r.headers));
        return res.end(Buffer.from(await r.arrayBuffer()));
      }
      const file=files.get(url.pathname);
      if(!file||req.method!=='GET'){res.writeHead(404);return res.end();}
      let text=await readFile(new URL(file,import.meta.url),'utf8');
      if(url.pathname==='/')text=text.replace('<html ','<html data-preview="synthetic" ');
      res.writeHead(200,{'Content-Type':file.endsWith('html')?'text/html; charset=utf-8':'text/javascript; charset=utf-8',
        'Cache-Control':'no-store'});
      res.end(text);
    }catch{res.writeHead(400);res.end();}
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const test=process.argv[2]==='--test-loopback';
  const server=preview(test);
  server.listen(test?0:8066,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port));
}
