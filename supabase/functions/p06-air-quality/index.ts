import {buildHandler} from './handler.mjs';

// Retain gateway JWT verification. Verify the caller as an application user.
Deno.serve(buildHandler(async (req: Request) => {
  const authorization=req.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return null;
  const project=Deno.env.get('SUPABASE_URL');
  const apikey=Deno.env.get('SUPABASE_ANON_KEY');
  if (!project || !apikey) throw Error();
  const response=await fetch(new URL('/auth/v1/user',project),{
    headers:{authorization,apikey},redirect:'error',signal:AbortSignal.timeout(5000)
  });
  if (response.status===401 || response.status===403) return null;
  if (!response.ok) throw Error();
  return response.json();
}));
