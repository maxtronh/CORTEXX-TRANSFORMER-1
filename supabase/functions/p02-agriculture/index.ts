import { buildHandler } from "./handler.mjs";

// The gateway still verifies JWTs. Check the caller against this project's Auth API.
async function authorize(request: Request) {
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return null;
  const project = Deno.env.get("SUPABASE_URL");
  const apikey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!project || !apikey) throw new Error();
  const result = await fetch(new URL("/auth/v1/user", project), {
    headers: { authorization, apikey }, redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (result.status === 401 || result.status === 403) return null;
  if (!result.ok) throw new Error();
  return result.json();
}
Deno.serve(buildHandler({authorize}));
