import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {handleFlood} from '../../supabase/functions/p03-flood/handler.mjs';

const assets=new Map([
  ['/', ['static/index.html','text/html']],
  ['/view.mjs',['static/view.mjs','text/javascript']],
  ['/contract.mjs',['../../supabase/functions/p03-flood/contract.mjs','text/javascript']]
]);
export function preview(){
  return createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://127.0.0.1');
      const asset=assets.get(url.pathname);
      if(!asset){
        const response=handleFlood(new Request(url,{method:req.method}));
        res.writeHead(response.status,Object.fromEntries(response.headers));
        return res.end(Buffer.from(await response.arrayBuffer()));
      }
      if(req.method!=='GET'){res.writeHead(405,{Allow:'GET'});return res.end();}
      let content=await readFile(new URL(asset[0],import.meta.url),'utf8');
      if(url.pathname==='/')content=content.replace('<html ','<html data-preview="synthetic" ');
      res.writeHead(200,{'Content-Type':asset[1]+'; charset=utf-8','Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff'});
      res.end(content);
    }catch{res.writeHead(400,{'Cache-Control':'no-store'});res.end();}
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const server=preview();
  server.listen(process.argv[2]==='--ephemeral'?0:8033,'127.0.0.1',()=>{
    console.log('http://127.0.0.1:'+server.address().port);
  });
}
