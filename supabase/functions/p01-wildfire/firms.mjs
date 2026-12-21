export const source = "VIIRS_NOAA20_NRT";
function *csv(text) {
  let row = [], value = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i+1] === '"') { value += '"'; i++; }
      else if (c === '"') quoted = false;
      else value += c;
    } else if (c === '"' && !value) quoted = true;
    else if (c === ",") { row.push(value); value = ""; }
    else if (c === "\r" || c === "\n") {
      if (c === "\r" && text[i+1] === "\n") i++;
      row.push(value);
      if (row.some(v => v.trim())) yield row;
      row = []; value = "";
    } else value += c;
  }
  if (quoted) throw new Error("invalid_csv");
  row.push(value);
  if (row.some(v => v.trim())) yield row;
}
const number = (s) => s?.trim() ? Number(s) : NaN;
const confidence = { h:"high", n:"nominal", l:"low", high:"high",nominal:"nominal",low:"low" };
export function observations(body, bounds) {
  const [west,south,east,north] = bounds;
  const lines = csv(body.replace(/^\uFEFF/, ""));
  const first = lines.next();
  const head = first.done ? [] : first.value.map(k => k.trim().toLowerCase());
  if (!["latitude","longitude","acq_date","acq_time","confidence","frp"].every(k => head.includes(k))) {
    throw new Error("unexpected_provider_schema");
  }
  const at = Object.fromEntries(head.map((key,i) => [key,i]));
  const features = [];
  let discarded = 0;
  for (const row of lines) {
    const lat = number(row[at.latitude]), lon = number(row[at.longitude]), power = number(row[at.frp]);
    const day = row[at.acq_date]?.trim(), time = row[at.acq_time]?.trim();
    if (!(lat >= south && lat <= north && lon >= west && lon <= east)
        || !/^\d{4}-\d{2}-\d{2}$/.test(day ?? "") || !/^\d{1,4}$/.test(time ?? "")) { discarded++; continue; }
    const hhmm = time.padStart(4,"0");
    const stamp = day + "T" + hhmm.slice(0,2) + ":" + hhmm.slice(2) + ":00Z";
    const date = new Date(stamp);
    if (Number.isNaN(+date) || date.toISOString().slice(0,16) !== stamp.slice(0,16)) { discarded++; continue; }
    const name = row[at.confidence]?.trim().toLowerCase();
    features.push({ type:"Feature",geometry:{type:"Point",coordinates:[lon,lat]},
      properties:{ acquired_at_utc:date.toISOString(), confidence_level:Object.hasOwn(confidence,name) ? confidence[name] : null,
        frp_mw:Number.isFinite(power) && power >= 0 ? power : null }});
  }
  if (!features.length && discarded) throw new Error("all_provider_rows_invalid");
  return {features,discarded};
}
export async function limitedText(response, maxBytes = 4_000_000) {
  if (!response.body) throw new Error("empty_body");
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let size=0, text="";
  try {
    for (;;) {
      const {value,done}=await reader.read();
      if(done) break;
      size+=value.byteLength;
      if(size>maxBytes) { await reader.cancel(); throw new Error("provider_body_too_large"); }
      text+=decoder.decode(value,{stream:true});
    }
    return text+decoder.decode();
  } finally { reader.releaseLock(); }
}
