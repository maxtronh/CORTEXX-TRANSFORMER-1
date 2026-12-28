import {dates,scene,stations,buildDay} from './contract.mjs';
export {dates,scene,metrics} from './contract.mjs';
// Original synthetic pilot values only.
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
  return buildDay(date,cells,monitors);
}
