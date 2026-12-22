import { catalog, compareScenes } from "../../../supabase/functions/p08-water/extent.mjs";
const get = (id) => document.getElementById(id);
const ns = "http://www.w3.org/2000/svg";
const dates = catalog().dates;
for (const key of ["earlier","later"]) for (const date of dates) get(key).add(new Option(date,date));
get("later").selectedIndex = dates.length-1;
const colors = { water:"#62c5f3",not_water:"#526b60",unknown:"#776f91",
  gain:"#76eac3",loss:"#ffae79",stable_water:"#62c5f3",stable_dry:"#526b60",excluded:"#776f91" };
function km2(m2) { return (m2 / 1e6).toFixed(2) + " km²"; }
function grid(result, layer) {
  const g = get("grid");
  const turn = get("turn").valueAsNumber * Math.PI/180;
  const pitch = get("pitch").valueAsNumber * Math.PI/180;
  function p(x,y,z=0) {
    x -= (result.width-1)/2; y -= (result.height-1)/2;
    const h = x*Math.cos(turn)-y*Math.sin(turn);
    const d = x*Math.sin(turn)+y*Math.cos(turn);
    const far = d*Math.cos(pitch)+z*Math.sin(pitch);
    const scale = 70 * 14/(14+far);
    return [400+h*scale, 215+(d*Math.sin(pitch)-z*Math.cos(pitch))*scale, far];
  }
  const data = layer === "change" ? result.transitions : result[layer].cells;
  function poly(points,fill,title) {
    const el = document.createElementNS(ns,"polygon");
    el.setAttribute("points", points.map((v) => v.slice(0,2).join(",")).join(" "));
    el.setAttribute("fill",fill); el.setAttribute("stroke","#1b2e40");
    if (title) {
      const t = document.createElementNS(ns,"title"); t.textContent = title; el.append(t);
    }
    g.append(el);
  }
  g.replaceChildren();
  const slab = [[-.52,-.52],[result.width-.48,-.52],[result.width-.48,result.height-.48],[-.52,result.height-.48]];
  poly(slab.map(([x,y]) => p(x,y,-.24)),"#0d1521");
  for (const cell of [...data].sort((a,b)=>p(b.x,b.y)[2]-p(a.x,a.y)[2])) {
    const {x,y} = cell;
    const state = cell.state ?? cell.classification;
    poly([p(x-.49,y-.49),p(x+.49,y-.49),p(x+.49,y+.49),p(x-.49,y+.49)],
      colors[state],"Cell "+(x+1)+", "+(y+1)+": "+state.replaceAll("_"," "));
  }
}
function render() {
  const result = compareScenes(get("earlier").value,get("later").value);
  const layer = get("layer").value;
  for (const key of ["grid","change","scenes"]) get(key).replaceChildren();
  get("legend").textContent = "";
  get("notice").textContent = result ? "" : "Choose an earlier date that comes before the later date.";
  if (!result) return;
  grid(result,layer);
  get("legend").textContent = layer === "change"
    ? "Mint: water gain · orange: loss · blue: unchanged water · green: unchanged dry · purple: excluded"
    : "Blue: water · green: not water · purple: unknown";
  const c = result.change;
  const values = [["Net change on shared valid coverage",km2(c.commonFootprintNetM2)],
    ["Gained / lost area",km2(c.gainedM2)+" / "+km2(c.lostM2)],
    ["Shared valid / excluded area",km2(c.commonValidAreaM2)+" / "+km2(c.excludedAreaM2)]];
  for (const [label,value] of values) {
    const term = document.createElement("dt"), def = document.createElement("dd");
    term.textContent=label; def.textContent=value; get("change").append(term,def);
  }
  for (const s of [result.earlier,result.later]) {
    const tr=document.createElement("tr");
    for (const value of [s.date,s.quality.validCells+" / "+s.quality.totalCells,
      km2(s.classifiedWaterM2),s.possibleWaterM2.map(km2).join(" to ")]) {
      const td=document.createElement("td"); td.textContent=value; tr.append(td);
    }
    get("scenes").append(tr);
  }
}
get("controls").addEventListener("submit",(e)=>e.preventDefault());
get("controls").addEventListener("input",render);
render();
