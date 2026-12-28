import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {handler} from '../../../supabase/functions/p20-urban-growth/handler.mjs';
const user={id:'preview',is_anonymous:false};
const edge=handler(()=>({user}));
const proxy=handler(()=>({user,invokeRaw:(path,signal)=>edge(new Request('http://localhost/'+path,{signal}))}),true);
const base='/projects/20-urban-growth/demo/';
export function preview(){
  return createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://127.0.0.1');
      if(url.pathname==='/api/p20-urban-growth'){
        const r=await proxy(new Request(url,{method:req.method}));
        res.writeHead(r.status,Object.fromEntries(r.headers));
        return res.end(Buffer.from(await r.arrayBuffer()));
      }
      const local=url.pathname===base;
      const name=local?'index.html':url.pathname.slice(base.length);
      if(!url.pathname.startsWith(base)||!['index.html','view.mjs','contract.mjs','growth.mjs'].includes(name)){
        res.writeHead(404);return res.end();
      }
      const prefix=['contract.mjs','growth.mjs'].includes(name)?'../../../supabase/functions/p20-urban-growth/':'';
      let data=await readFile(new URL(prefix+name,import.meta.url),'utf8');
      if(local)data=data.replace('<html ','<html data-preview="yes" ');
      res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html; charset=utf-8':'text/javascript',
        'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'"});
      res.end(data);
    }catch{res.writeHead(500);res.end();}
  });
}
if(import.meta.url===pathToFileURL(process.argv[1]).href){
  const app=preview();
  app.listen(process.argv.includes('--test')?0:8020,'127.0.0.1',()=>console.log('http://127.0.0.1:'+app.address().port+base));
}
