import {authenticated} from './handler.mjs';

// Deployment must retain the gateway JWT check and verify an app user.
Deno.serve(authenticated(async (req: Request) => {
  const authorization=req.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return null;
  const project=Deno.env.get('SUPABASE_URL');
  const apikey=Deno.env.get('SUPABASE_ANON_KEY');
  if (!project || !apikey) throw Error();
  const r=await fetch(new URL('/auth/v1/user',project),{
    headers:{authorization,apikey},redirect:'error',signal:AbortSignal.timeout(5000)
  });
  if (r.status===401 || r.status===403) return null;
  if (!r.ok) throw Error();
  return r.json();
}));
