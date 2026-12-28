import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {handleCoastal} from '../../supabase/functions/p04-coastal/handler.mjs';

const assets=new Map([
  ['/', ['static/index.html','text/html']],
  ['/map.mjs',['static/map.mjs','text/javascript']],
  ['/contract.mjs',['../../supabase/functions/p04-coastal/contract.mjs','text/javascript']]
]);
export function preview(){
  return createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,'http://127.0.0.1');
      const asset=assets.get(url.pathname);
      if(!asset){
        const response=handleCoastal(new Request(url,{method:req.method}));
        res.writeHead(response.status,Object.fromEntries(response.headers));
        return res.end(Buffer.from(await response.arrayBuffer()));
      }
      if(req.method!=='GET'){res.writeHead(405,{Allow:'GET'});return res.end();}
      let html=await readFile(new URL(asset[0],import.meta.url),'utf8');
      if(url.pathname==='/')html=html.replace('<html ','<html data-preview="synthetic" ');
      res.writeHead(200,{'Content-Type':asset[1]+'; charset=utf-8','Cache-Control':'no-store',
        'X-Content-Type-Options':'nosniff'});
      res.end(html);
    }catch{res.writeHead(400,{'Cache-Control':'no-store'});res.end();}
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const server=preview();
  server.listen(process.argv[2]==='--ephemeral'?0:8044,'127.0.0.1',()=>{
    console.log('http://127.0.0.1:'+server.address().port);
  });
}
