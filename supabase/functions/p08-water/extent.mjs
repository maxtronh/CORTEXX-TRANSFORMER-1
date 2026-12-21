// Equal-area fictional cells in a local metric grid. No coordinates imply a real basin.
export const metadata = Object.freeze({
  id: "demo-reservoir", schema: "p08-water/extent-v1", synthetic: true,
  source: "Invented classification fixture; not imagery",
  cellMetres: 100, width: 8, height: 7, units: "m²",
});
const scenes = {
  "2025-06-10": ["........","...ww...","..wwww..","..wwww..","...www..","....w...","........"],
  "2025-07-10": ["........","..www...","..wwww..",".wwwwww.","..wwww..","...ww...","........"],
  "2025-08-10": ["..??....","..??w...","..www?..","..wwww..","..ww.w..","...w....","........"],
};
const keys = Object.keys(scenes);
const cellArea = metadata.cellMetres ** 2;
export function catalog() { return { ...metadata, dates: keys.slice() }; }
export function getScene(date) {
  if (!keys.includes(date)) return null;
  const rows = scenes[date];
  const cells = rows.flatMap((row, y) => Array.from(row, (char, x) => ({
    x, y, classification: char === "w" ? "water" : char === "?" ? "unknown" : "not_water",
  })));
  const water = cells.filter((c) => c.classification === "water").length;
  const unknown = cells.filter((c) => c.classification === "unknown").length;
  return { date, cells, quality: { validCells: cells.length - unknown, totalCells: cells.length },
    classifiedWaterM2: water * cellArea, unclassifiedM2: unknown * cellArea,
    possibleWaterM2: [(water) * cellArea, (water + unknown) * cellArea] };
}
export function compareScenes(earlier, later) {
  if (earlier >= later) return null;
  const a = getScene(earlier), b = getScene(later);
  if (!a || !b) return null;
  const transitions = a.cells.map((cell, i) => {
    const from = cell.classification, to = b.cells[i].classification;
    return { x: cell.x, y: cell.y, state: from === "unknown" || to === "unknown" ? "excluded"
      : from === to ? (from === "water" ? "stable_water" : "stable_dry")
      : to === "water" ? "gain" : "loss" };
  });
  const count = (state) => transitions.filter((t) => t.state === state).length;
  const gainedM2 = count("gain") * cellArea, lostM2 = count("loss") * cellArea;
  return { ...metadata, earlier: a, later: b, transitions,
    change: { gainedM2, lostM2, commonFootprintNetM2: gainedM2 - lostM2,
      commonValidAreaM2: (transitions.length - count("excluded")) * cellArea,
      excludedAreaM2: count("excluded") * cellArea } };
}

