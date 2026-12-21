// Deliberately invented fixtures. Coordinates are for orientation, not monitoring sites.
export const scene = Object.freeze({ region: "Central India fixture", center: [79.09, 21.15],
  provenance: "cortexx-synthetic-v1", synthetic: true, cellSizeDeg: 0.08 });
export const metrics = Object.freeze({
  aod: { name: "Satellite aerosol optical depth", unit: "dimensionless at 550 nm", scale: 0.8 },
  pm25: { name: "Ground PM2.5", unit: "µg/m³, hourly average", scale: 75 },
});
const stations = [
  { id: "DEMO-A", lon: 79.07, lat: 21.16, cell: "C4" },
  { id: "DEMO-B", lon: 79.176, lat: 21.22, cell: "C8" },
  { id: "DEMO-C", lon: 79.006, lat: 21.07, cell: "C0" },
  { id: "DEMO-D", lon: 79.25, lat: 21.15, cell: null },
];
export const dates = Object.freeze(["2025-11-04", "2025-11-05", "2025-11-06"]);
const aerosol = [
  [0.22, 0.32, 0.28, 0.44, 0.51, 0.46, null, 0.35, 0.36],
  [0.20, 0.25, 0.18, 0.30, null, 0.32, 0.23, 0.27, 0.28],
  [0.36, 0.45, 0.54, 0.48, 0.61, 0.73, null, 0.47, null],
];
const ground = [
  [34, 27, 24, 31],
  [25, 14, null, 18],
  [58, 50, 47, 43],
];
export function selectDay(date) {
  const i = dates.indexOf(date);
  if (i < 0) return null;
  const retrievalUtc = date + "T06:20:00Z";
  const cells = aerosol[i].map((aod, j) => ({
    id: "C" + j, lon: scene.center[0] + ((j % 3) - 1) * scene.cellSizeDeg,
    lat: scene.center[1] + (Math.floor(j / 3) - 1) * scene.cellSizeDeg,
    aod, qa: aod === null ? "screened" : "usable", retrievalUtc,
  }));
  const monitors = stations.map((s, j) => ({
    ...s, pm25: ground[i][j], startUtc: date + (j === 2 ? "T07:00:00Z" : "T06:00:00Z"),
    endUtc: date + (j === 2 ? "T08:00:00Z" : "T07:00:00Z"),
  }));
  const matches = monitors.map((monitor) => {
    const cell = cells.find((c) => c.id === monitor.cell);
    const reason = monitor.pm25 === null ? "Missing monitor value"
      : !cell ? "Outside fixture grid" : cell.qa !== "usable" ? "Satellite retrieval screened"
      : !(monitor.startUtc <= cell.retrievalUtc && cell.retrievalUtc < monitor.endUtc)
      ? "Retrieval outside monitor averaging interval" : null;
    return { monitorId: monitor.id, candidateCellId: cell?.id ?? null, status: reason ?? "Paired",
      pm25: monitor.pm25, pairedAod: reason === null ? (cell?.aod ?? null) : null };
  });
  return { schema: "p06-air-quality/v1", date, scene, metrics, cells, monitors, matches, summary: {
    usableCells: cells.filter((c) => c.qa === "usable").length, totalCells: cells.length,
    reportingMonitors: monitors.filter((m) => m.pm25 !== null).length, totalMonitors: monitors.length,
    matched: matches.filter((m) => m.status === "Paired").length,
  } };
}

