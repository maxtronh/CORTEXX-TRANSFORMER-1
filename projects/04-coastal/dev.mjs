import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const routes=new Map([
  ['/', ['static/index.html','text/html']],
  ['/map.mjs',['static/map.mjs','text/javascript']],
  ['/coast.mjs',['../../supabase/functions/p04-coastal/coast.mjs','text/javascript']]
]);
createServer(async(req,res)=>{
 if(req.method!=='GET'){res.writeHead(405,{Allow:'GET'});return res.end();}
 const path=new URL(req.url,'http://localhost').pathname, asset=routes.get(path);
 if(!asset){res.writeHead(404);return res.end();}
 try{
  const data=await readFile(new URL(asset[0],import.meta.url));
  res.writeHead(200,{'Content-Type':asset[1]+'; charset=utf-8','X-Content-Type-Options':'nosniff'});
  res.end(data);
 }catch{res.writeHead(500);res.end('Preview asset unavailable');}
}).listen(8044,'127.0.0.1',()=>console.log('Coastal preview: http://127.0.0.1:8044'));
