// Trusted server adapter. Create a fresh user-scoped SDK client per request.
// Never import the preview handler into the shared host.
export async function agricultureRoute(request, getUserClient){
  const respond=(status,body={error:'Agriculture unavailable'})=>
    Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
  if(request.method!=='GET')return respond(405);
  const {pathname,search,searchParams}=new URL(request.url);
  if(!['/api/p02-agriculture/weather','/api/p02-agriculture/presets'].includes(pathname))return respond(404);
  const keys=pathname.endsWith('/weather')?['preset','start','end']:[];
  if([...searchParams].length!==keys.length||keys.some(k=>searchParams.getAll(k).length!==1))return respond(400);
  try{
    const client=await getUserClient(request);
    if(!client)return respond(401);
    const {data,error}=await client.auth.getUser();
    if(error||!data?.user?.id||data.user.is_anonymous!==false)return respond(401);
    const result=await client.functions.invoke(pathname.slice(5)+search,{
      method:'GET',signal:AbortSignal.any([request.signal,AbortSignal.timeout(17500)])
    });
    if(result.error){
      const code=result.error.context?.status;
      return respond([400,401,403,404,422,503].includes(code)?code:502);
    }
    if(result.data?.synthetic!==false)return respond(502);
    return respond(200,result.data);
  }catch{return respond(503);}
}
