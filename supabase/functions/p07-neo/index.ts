import {handler} from './handler.mjs';

// Keep gateway JWT verification enabled. Require an authenticated app user too.
Deno.serve(handler(async (req: Request)=>{
  const authorization=req.headers.get('Authorization');
  if(!authorization?.startsWith('Bearer '))return null;
  const project=Deno.env.get('SUPABASE_URL');
  const apikey=Deno.env.get('SUPABASE_ANON_KEY');
  if(!project||!apikey)throw Error();
  const result=await fetch(new URL('/auth/v1/user',project),{
    headers:{authorization,apikey},redirect:'error',signal:AbortSignal.timeout(5000)
  });
  if([401,403].includes(result.status))return null;
  if(!result.ok)throw Error();
  return {user:await result.json()};
}));
