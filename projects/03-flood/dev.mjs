// Local static preview only. This does not connect to an API or database.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const assets=new Map([
 ['/', ['static/index.html','text/html']],
 ['/view.mjs',['static/view.mjs','text/javascript']],
 ['/demo.mjs',['../../supabase/functions/p03-flood/demo.mjs','text/javascript']]
]);
createServer(async(req,res)=>{
 if(req.method!=='GET') {res.writeHead(405,{Allow:'GET'});return res.end();}
 const asset=assets.get(new URL(req.url,'http://localhost').pathname);
 if(!asset) {res.writeHead(404);return res.end();}
 try {
  const data=await readFile(new URL(asset[0],import.meta.url));
  res.writeHead(200,{'Content-Type':asset[1]+'; charset=utf-8','X-Content-Type-Options':'nosniff'});
  res.end(data);
 } catch {res.writeHead(500);res.end('Preview asset unavailable');}
}).listen(8033,'127.0.0.1',()=>console.log('Flood preview: http://127.0.0.1:8033'));
