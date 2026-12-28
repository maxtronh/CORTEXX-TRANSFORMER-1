// Loopback-only, synthetic preview. No credentials, provider or hosted transport.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {preview} from './fixture.mjs';
const files={'/':['index.html','text/html'],'/static/app.js':['app.js','text/javascript'],'/static/app.css':['app.css','text/css']};
createServer(async (req,res)=>{
  try{
    const url=new URL(req.url,'http://127.0.0.1');
    if(url.pathname.startsWith('/api/p02-agriculture/')){
      url.pathname=url.pathname.slice('/api/p02-agriculture'.length);
      const response=await preview(new Request(url,{method:req.method}));
      res.writeHead(response.status,Object.fromEntries(response.headers));
      return res.end(Buffer.from(await response.arrayBuffer()));
    }
    const file=files[url.pathname];
    if(!file){res.writeHead(404);return res.end();}
    res.writeHead(200,{'Content-Type':file[1]+'; charset=utf-8'});
    const content=await readFile(new URL('./static/'+file[0],import.meta.url));
    res.end(file[0]==='index.html'?content.toString().replace('<html ', '<html data-preview="synthetic" '):content);
  }catch{if(!res.headersSent)res.writeHead(500);res.end();}
}).listen(8022,'127.0.0.1',()=>console.log('Synthetic only: http://127.0.0.1:8022'));
