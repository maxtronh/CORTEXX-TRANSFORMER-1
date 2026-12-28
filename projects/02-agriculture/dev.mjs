import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {buildHandler} from '../../supabase/functions/p02-agriculture/handler.mjs';
const localHandler=buildHandler();
const remote=process.env.AG_SUPABASE_FUNCTION_URL;
const token=process.env.AG_SUPABASE_ACCESS_TOKEN;
if (remote && (!/^https:\/\/[a-z0-9]+\.supabase\.co\/functions\/v1\/p02-agriculture$/.test(remote) || !token)) {
  throw Error('Provide a valid Supabase function URL and a server-side user access token.');
}
async function api(request) {
  if (!remote || request.method !== 'GET') return localHandler(request);
  const url=new URL(request.url);
  if (!['/presets','/weather'].includes(url.pathname)) return localHandler(request);
  return fetch(remote+url.pathname+url.search,{
    headers:{Authorization:'Bearer '+token},
    redirect:'error',signal:AbortSignal.timeout(18000)
  });
}
const files={'/':['index.html','text/html'],'/static/app.js':['app.js','text/javascript'],'/static/app.css':['app.css','text/css']};
createServer(async (req,res) => {
  try {
    const url=new URL(req.url,'http://localhost');
    if (url.pathname.startsWith('/api/v1/')){
      url.pathname=url.pathname.slice('/api/v1'.length);
      const response=await api(new Request(url,{method:req.method}));
      res.writeHead(response.status,Object.fromEntries(response.headers));
      return res.end(Buffer.from(await response.arrayBuffer()));
    }
    const f=files[url.pathname];
    if (!f) {res.writeHead(404);return res.end();}
    res.writeHead(200,{'Content-Type':f[1]+'; charset=utf-8'});
    res.end(await readFile(new URL('./static/'+f[0],import.meta.url)));
  } catch {if(!res.headersSent)res.writeHead(500);res.end();}
}).listen(8022,'127.0.0.1',()=>console.log('Local Agriculture workspace: http://127.0.0.1:8022'));
