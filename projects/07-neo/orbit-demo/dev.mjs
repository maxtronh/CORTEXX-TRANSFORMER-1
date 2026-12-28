import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {handler} from '../../../supabase/functions/p07-neo/handler.mjs';

const user={id:'local-sample',is_anonymous:false};
const edge=handler(()=>({user}));
const route=handler(()=>({user,invokeRaw:(path,signal)=>edge(new Request('http://localhost/'+path,{signal}))}),true);
const assets=new Map(['index.html','viewer.mjs','geometry.mjs','contract.mjs'].map((name,i)=>
  ['/p07/'+name,new URL((i>1?'../../../supabase/functions/p07-neo/':'')+name,import.meta.url)]));
export function server(){
  return createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://127.0.0.1');
      if(url.pathname==='/api/p07-neo'){
        const result=await route(new Request(url,{method:req.method}));
        res.writeHead(result.status,Object.fromEntries(result.headers));
        return res.end(Buffer.from(await result.arrayBuffer()));
      }
      const local=url.pathname==='/p07/';
      const file=assets.get(local?'/p07/index.html':url.pathname);
      if(!file||req.method!=='GET'){res.writeHead(404);return res.end();}
      let source=await readFile(file,'utf8');
      if(local)source=source.replace('<html ','<html data-local="sample" ');
      res.writeHead(200,{'Content-Type':file.pathname.endsWith('.html')?'text/html; charset=utf-8':'text/javascript',
        'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"});
      res.end(source);
    }catch{res.writeHead(500);res.end();}
  });
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const app=server();
  app.listen(process.argv.includes('--test')?0:8077,'127.0.0.1',()=>console.log('http://127.0.0.1:'+app.address().port));
}
