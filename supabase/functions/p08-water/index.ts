import { catalog, compareScenes } from "./extent.mjs";
Deno.serve((req: Request) => {
  const reply = (body: unknown, status = 200, extras: Record<string,string> = {}) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store", ...extras } });
  if (req.method !== "GET") return reply({ error: "method_not_allowed" }, 405, { Allow: "GET" });
  const q = new URL(req.url).searchParams;
  if (!q.size) return reply(catalog());
  if ([...q.keys()].some((k) => k !== "earlier" && k !== "later")
      || q.getAll("earlier").length !== 1 || q.getAll("later").length !== 1) {
    return reply({ error: "expected_one_earlier_and_one_later" }, 400);
  }
  const earlier = q.get("earlier")!, later = q.get("later")!;
  if (!catalog().dates.includes(earlier) || !catalog().dates.includes(later)) {
    return reply({ error: "fixture_date_not_found", dates: catalog().dates }, 404);
  }
  const result = compareScenes(earlier,later);
  return result ? reply(result) : reply({ error: "earlier_date_must_precede_later" }, 400);
});

