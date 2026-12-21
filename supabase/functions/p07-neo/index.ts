import { catalog, describeOrbit, metadata } from "./geometry.mjs";
Deno.serve((req: Request) => {
  const response = (value: unknown, status = 200, extra: Record<string, string> = {}) =>
    Response.json(value, { status, headers: { "Cache-Control": "no-store", ...extra } });
  if (req.method !== "GET") return response({ error: "method_not_allowed" }, 405, { Allow: "GET" });
  const query = new URL(req.url).searchParams;
  if ([...query.keys()].some((key) => key !== "orbit") || query.getAll("orbit").length > 1) {
    return response({ error: "invalid_query", allowed: ["orbit"] }, 400);
  }
  const id = query.get("orbit");
  if (id === null) return response({ ...metadata, available: catalog() });
  const orbit = describeOrbit(id);
  return orbit ? response(orbit) : response({ error: "unknown_fixture", available: catalog() }, 404);
});
