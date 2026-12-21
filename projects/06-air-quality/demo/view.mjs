import { dates, metrics, selectDay } from "../../../supabase/functions/p06-air-quality/model.mjs";
const get = (id) => document.getElementById(id);
const picker = get("date");
for (const d of dates) picker.add(new Option(d, d));
const ns = "http://www.w3.org/2000/svg";
const svg = get("scene");
function shape(tag, attrs, label) {
  const el = document.createElementNS(ns, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  if (label) { const title = document.createElementNS(ns, "title"); title.textContent = label; el.append(title); }
  svg.append(el);
}
function render() {
  const data = selectDay(picker.value);
  const layer = get("layer").value;
  const metric = metrics[layer];
  const turn = get("bearing").valueAsNumber * Math.PI / 180;
  const pitch = get("pitch").valueAsNumber * Math.PI / 180;
  function point(x, y, z = 0) {
    const horizontal = x * Math.cos(turn) - y * Math.sin(turn);
    const depth = x * Math.sin(turn) + y * Math.cos(turn);
    const far = depth * Math.cos(pitch) + z * Math.sin(pitch);
    const lift = depth * Math.sin(pitch) - z * Math.cos(pitch);
    const perspective = 9 / (9 + far);
    return [395 + horizontal * 106 * perspective, 260 + lift * 106 * perspective, far];
  }
  function pos(item) {
    return [(item.lon - data.scene.center[0]) / data.scene.cellSizeDeg,
      (data.scene.center[1] - item.lat) / data.scene.cellSizeDeg];
  }
  const queued = [];
  function face(coords, fill, stroke, label) {
    const vertices = coords.map((p) => point(...p));
    queued.push({ z: vertices.reduce((sum, p) => sum + p[2], 0) / vertices.length,
      draw: () => shape("polygon", { points: vertices.map((p) => p.slice(0,2).join(",")).join(" "),
        fill, stroke, "stroke-width": 1.4 }, label) });
  }
  function corners(x, y, w, z) { return [[x-w,y-w,z],[x+w,y-w,z],[x+w,y+w,z],[x-w,y+w,z]]; }
  function column(x, y, value, width, label, palette) {
    const base = corners(x, y, width, 0);
    const height = value === null ? 0 : 1.6 * value / metric.scale;
    const top = corners(x, y, width, height);
    if (height > 0) for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      face([base[i], base[j], top[j], top[i]], palette[i % 2], "#15283a", label);
    }
    face(top, value === null ? "#3f4e65" : palette[2], "#b4c6d7", label);
  }
  svg.replaceChildren();
  for (const cell of data.cells) {
    const [x,y] = pos(cell);
    if (layer === "aod") column(x,y,cell.aod,0.43,cell.id + ": " + (cell.aod ?? "screened"),["#337b9a","#205779","#94def4"]);
    else face(corners(x,y,.48,0),"#263e51","#718da8",cell.id);
  }
  if (layer === "pm25") for (const station of data.monitors) {
    const [x,y] = pos(station);
    column(x,y,station.pm25,0.12,station.id + ": " + (station.pm25 ?? "missing"),["#a56436","#794723","#ffc18c"]);
  }
  queued.sort((a,b) => b.z - a.z).forEach((f) => f.draw());
  get("legend").textContent = metric.name + " · " + metric.unit + " · grey = missing or screened";
  const s = data.summary;
  get("summary").textContent = s.usableCells + "/" + s.totalCells + " satellite cells usable · " +
    s.reportingMonitors + "/" + s.totalMonitors + " monitors reporting · " + s.matched + " paired";
  const rows = data.matches.map((m) => {
    const tr = document.createElement("tr");
    for (const value of [m.monitorId,m.pm25,m.candidateCellId,m.pairedAod,m.status]) {
      const td = document.createElement("td");
      td.textContent = value ?? "—";
      tr.append(td);
    }
    return tr;
  });
  get("pairs").replaceChildren(...rows);
}
document.querySelector("form").addEventListener("submit", (event) => event.preventDefault());
for (const id of ["date","layer","bearing","pitch"]) get(id).addEventListener("input", render);
render();
