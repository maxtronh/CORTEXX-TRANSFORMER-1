import { dates, scene, selectDay } from "./model.mjs";
Deno.serve((request: Request) => {
  const response = (body: unknown, status = 200, extra: Record<string,string> = {}) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store", ...extra } });
  if (request.method !== "GET") return response({ error: "method_not_allowed" }, 405, { Allow: "GET" });
  const params = new URL(request.url).searchParams;
  if ([...params.keys()].some((key) => key !== "date") || params.getAll("date").length > 1) {
    return response({ error: "invalid_query", allowed: ["date"] }, 400);
  }
  const date = params.get("date");
  if (date === null) return response({ schema: "p06-air-quality/v1", scene, dates });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return response({ error: "invalid_date_format" }, 400);
  const day = selectDay(date);
  return day ? response(day) : response({ error: "fixture_date_not_found", dates }, 404);
});
