// Test-only loopback server. Simulate the user-scoped SDK without any secrets.
import {preview} from '../dev.mjs';
import {coastalRoute} from '../proxy.mjs';
import {authenticated} from '../../../supabase/functions/p04-coastal/handler.mjs';

const server=preview();
const [serveAsset]=server.listeners('request');
server.off('request',serveAsset);
server.on('request',async (req,res)=>{
  if(!req.url.startsWith('/api/'))return serveAsset(req,res);
  const scenario=req.headers['x-test-scenario'];
  const user={id:'fixture',is_anonymous:false};
  const request=new Request(new URL(req.url,'http://127.0.0.1'),{method:req.method});
  const response=await coastalRoute(request,()=>({
    auth:{getUser:()=>({data:{user:scenario==='unauthorized'?null:user}})},
    functions:{async invoke(name,options){
      if(scenario==='failure')return {error:{context:{status:503}}};
      if(scenario==='empty')return {data:{}};
      const edge=await authenticated(()=>user)(new Request('http://127.0.0.1/functions/v1/'+name,options));
      return edge.ok?{data:await edge.json()}:{error:{context:{status:edge.status}}};
    }}
  }));
  res.writeHead(response.status,{...Object.fromEntries(response.headers),'x-test-adapter':'coastalRoute'});
  res.end(Buffer.from(await response.arrayBuffer()));
});
if(process.argv[2]==='--serve')server.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+server.address().port));
