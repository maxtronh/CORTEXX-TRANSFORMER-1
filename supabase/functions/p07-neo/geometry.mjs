// Teaching examples, not JPL object records or orbital predictions.
const fixtures = [
  { id: "tilted", label: "Tilted demo orbit", aAu: 1.33, e: 0.29, iDeg: 33, nodeDeg: 52, periDeg: 36 },
  { id: "eccentric", label: "Eccentric demo orbit", aAu: 1.77, e: 0.58, iDeg: 17, nodeDeg: 137, periDeg: 78 },
  { id: "coplanar", label: "Coplanar demo orbit", aAu: 1.15, e: 0.18, iDeg: 0, nodeDeg: 0, periDeg: 26 },
];
export const metadata = Object.freeze({
  mode: "sample", center: "Sun", schema: "p07-neo/orbit-geometry-v1", source: "Synthetic teaching fixtures", synthetic: true,
  frame: "Sun-centered illustrative reference plane, not a published ephemeris frame",
  distanceUnit: "AU", angleUnit: "degrees", parameterization: "true anomaly, not elapsed time",
});
const rad = (degrees) => degrees * Math.PI / 180;
export function catalog() {
  return fixtures.map(({ id, label }) => ({ id, label }));
}
export function orbitPoint(el, anomalyDeg) {
  const {aAu:a,e,iDeg:i,nodeDeg:n,periDeg:w}=el;
  if (![a,e,i,n,w,anomalyDeg].every(Number.isFinite) ||
      a<=0 || a>10000 || e<0 || e>=1 || i<0 || i>180 ||
      n<0 || n>=360 || w<0 || w>=360 || anomalyDeg<0 || anomalyDeg>360)
    throw RangeError("Invalid sample elements");
  const nu = rad(anomalyDeg%360);
  const r = el.aAu * (1 - el.e * el.e) / (1 + el.e * Math.cos(nu));
  const u = nu + rad(el.periDeg);
  const node = rad(el.nodeDeg);
  const inclination = rad(el.iDeg);
  const x = r * Math.cos(u);
  const yp = r * Math.sin(u);
  const y = yp * Math.cos(inclination);
  return [
    x * Math.cos(node) - y * Math.sin(node),
    x * Math.sin(node) + y * Math.cos(node),
    yp * Math.sin(inclination),
  ];
}
export function describeOrbit(id) {
  const elements = fixtures.find((f) => f.id === id);
  if (!elements) return null;
  return { ...metadata, elements: { ...elements },
    perihelionAu: elements.aAu * (1 - elements.e), aphelionAu: elements.aAu * (1 + elements.e),
    inclinationDeg: elements.iDeg,
    ascendingNode: elements.iDeg % 180 === 0 ? null : orbitPoint(elements, (360-elements.periDeg)%360),
    descendingNode: elements.iDeg % 180 === 0 ? null : orbitPoint(elements, (540-elements.periDeg)%360),
    trace: Array.from({length: 181}, (_, i) => orbitPoint(elements, i * 2)),
  };
}

