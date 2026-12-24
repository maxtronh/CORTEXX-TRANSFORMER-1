import regions from "./regions.json" with { type:"json" };
import { limitedText, observations, source } from "./firms.mjs";
const catalog = regions as Record<string, number[]>;
type Snapshot = { type: string; features: unknown[]; metadata: Record<string, unknown>; expires: number };
const cache = new Map<string, Snapshot>();
const pending = new Map<string, Promise<Snapshot>>();
Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  const allowedOrigins = (Deno.env.get("WILDFIRE_ALLOWED_ORIGINS") ?? "")
    .split(",").map(value => value.trim()).filter(value => {
      try {
        const url = new URL(value);
        return ["https:", "http:"].includes(url.protocol) && url.origin === value;
      } catch { return false; }
    });
  const headers: Record<string,string> = { "Cache-Control": "no-store", "Vary": "Origin" };
  const send = (value: unknown, status = 200, extra: Record<string,string> = {}) =>
    Response.json(value, { status, headers: { ...headers, ...extra } });
  if (origin !== null && !allowedOrigins.includes(origin)) return send({error:"origin_not_allowed"},403);
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  if (request.method === "OPTIONS") {
    const requested = request.headers.get("Access-Control-Request-Headers") ?? "";
    const permitted = ["authorization", "apikey", "content-type", "x-client-info"];
    const unsupported = requested && requested.toLowerCase().split(",").some(h => !permitted.includes(h.trim()));
    if (unsupported || !origin || request.headers.get("Access-Control-Request-Method") !== "GET") {
      return send({error:"invalid_preflight"},400);
    }
    return new Response(null,{status:204,headers:{
      ...headers,
      "Access-Control-Allow-Methods":"GET, OPTIONS",
      "Access-Control-Allow-Headers":permitted.join(", "),
    }});
  }
  if (request.method !== "GET") return send({error:"method_not_allowed"},405,{Allow:"GET, OPTIONS"});
  const q = new URL(request.url).searchParams;
  const region = q.get("region")?.toUpperCase() ?? "";
  if ([...q.keys()].some(k=>k!=="region") || q.getAll("region").length!==1 || !/^[A-Z]{2}$/.test(region)) {
    return send({error:"expected_region_code"},400);
  }
  if (!Object.hasOwn(catalog,region)) return send({error:"unknown_region"},404);
  const token = request.headers.get("Authorization");
  if (!token?.startsWith("Bearer ")) return send({error:"sign_in_required"},401);
  const project = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  if (!project || !anon) return send({error:"auth_unavailable"},503);
  // The platform verifies JWTs. A separate user lookup also excludes project-level anon JWTs.
  try {
    const check = await fetch(new URL("/auth/v1/user",project), {
      headers:{ apikey:anon, Authorization:token }, redirect:"error", signal:AbortSignal.timeout(5000),
    });
    if (!check.ok) {
      await check.body?.cancel();
      return check.status===401||check.status===403 ? send({error:"sign_in_required"},401) : send({error:"auth_unavailable"},503);
    }
    const user = await check.json();
    if (typeof user.id !== "string" || !user.id || user.is_anonymous !== false) return send({error:"sign_in_required"},401);
  } catch { return send({error:"auth_unavailable"},503); }
  const key = Deno.env.get("FIRMS_MAP_KEY")?.trim();
  if (!key) return send({error:"firms_not_configured"},503);
  const now = Date.now();
  const cached = cache.get(region);
  if (cached && cached.expires > now) {
    return send({type:cached.type, features:cached.features, metadata:{...cached.metadata, cache_hit:true}});
  }
  const inflight = pending.get(region);
  if (!inflight && pending.size >= 3) return send({error:"busy_retry_later"},503,{"Retry-After":"30"});
  const query = inflight ?? (async () => {
    const bounds = catalog[region];
    const path = "/api/area/csv/"+encodeURIComponent(key)+"/"+source+"/"+bounds.join(",")+"/1";
    const upstream = await fetch(new URL(path,"https://firms.modaps.eosdis.nasa.gov"), {
      redirect:"error",headers:{Accept:"text/csv"},signal:AbortSignal.timeout(18000),
    });
    if (!upstream.ok) { await upstream.body?.cancel(); throw new Error("provider_unavailable"); }
    const result = observations(await limitedText(upstream),bounds);
    const received = new Date();
    const midnight = Math.floor(now / 86400000) * 86400000 + 86400000;
    const snapshot = { type:"FeatureCollection",features:result.features,
      metadata:{ source, region, bounds, days:1, retrieved_at_utc:received.toISOString(),
        discarded_rows:result.discarded, cache_hit:false, interpretation:"Satellite detections, not verified incidents or a statement of no fire." },
      expires: Math.min(received.getTime()+600000,midnight) };
    cache.set(region,snapshot);
    return snapshot;
  })();
  if (!inflight) pending.set(region,query);
  try {
    const result = await query;
    return send({type:result.type, features:result.features, metadata:result.metadata});
  } catch { return send({error:"firms_unavailable"},502); }
  finally { if (!inflight) pending.delete(region); }
});
