import {protectedFlood} from './handler.mjs';

// Keep gateway JWT verification enabled. Only the application user is eligible.
Deno.serve(protectedFlood(async (request: Request) => {
  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return null;
  const project = Deno.env.get('SUPABASE_URL');
  const apikey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!project || !apikey) throw Error();
  const result = await fetch(new URL('/auth/v1/user', project), {
    headers: {authorization, apikey}, redirect:'error', signal:AbortSignal.timeout(5000),
  });
  if (result.status === 401 || result.status === 403) return null;
  if (!result.ok) throw Error();
  return result.json();
}));
