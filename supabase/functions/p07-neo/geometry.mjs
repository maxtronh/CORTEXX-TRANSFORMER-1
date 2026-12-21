// Teaching examples, not JPL object records or orbital predictions.
const fixtures = [
  { id: "tilted", label: "Tilted demo orbit", aAu: 1.33, e: 0.29, iDeg: 33, nodeDeg: 52, periDeg: 36 },
  { id: "eccentric", label: "Eccentric demo orbit", aAu: 1.77, e: 0.58, iDeg: 17, nodeDeg: 137, periDeg: 78 },
  { id: "coplanar", label: "Coplanar demo orbit", aAu: 1.15, e: 0.18, iDeg: 0, nodeDeg: 0, periDeg: 26 },
];
export const metadata = Object.freeze({
  schema: "p07-neo/orbit-geometry-v1", source: "Synthetic teaching fixtures", synthetic: true,
  frame: "Sun-centered illustrative reference plane, not a published ephemeris frame",
  distanceUnit: "AU", angleUnit: "degrees", parameterization: "true anomaly, not elapsed time",
});
const rad = (degrees) => degrees * Math.PI / 180;
export function catalog() {
  return fixtures.map(({ id, label }) => ({ id, label }));
}
export function orbitPoint(el, anomalyDeg) {
  const nu = rad(anomalyDeg);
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
    ascendingNode: elements.iDeg === 0 ? null : orbitPoint(elements, -elements.periDeg),
    descendingNode: elements.iDeg === 0 ? null : orbitPoint(elements, 180 - elements.periDeg),
    trace: Array.from({length: 181}, (_, i) => orbitPoint(elements, i * 2)),
  };
}

