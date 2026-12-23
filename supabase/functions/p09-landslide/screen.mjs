// Schematic terrain and 72-hour rainfall totals: no real-world locations or observations.
export const meta = Object.freeze({ schema:"p09-landslide/screen-v1", source:"Synthetic hillside v1",
  synthetic:true, spacingM:100, vertexCount:8, rainfallWindowHours:72,
  demoThresholds:{ slopeDeg:24, rainfallMm:90 } });
const cases = ["dry-demo","wet-demo","gapped-demo"];
const vertices = Array.from({length:meta.vertexCount},(_,y) =>
  Array.from({length:meta.vertexCount},(_,x) => {
    if (x===6 && y===2) return null;
    const ridge = 305*Math.exp(-(((x-4.3)/2.5)**2+((y-3.0)/2.2)**2));
    return Math.round(315 + 17*x + ridge - 10*y);
  }));
export function catalog() { return { ...meta, cases: cases.slice() }; }
export function screen(id) {
  if (!cases.includes(id)) return null;
  const tiles = [];
  const counts = { "both":0,"slope-only":0,"rain-only":0,"neither":0,"unassessed":0 };
  for (let y=0;y<vertices.length-1;y++) for (let x=0;x<vertices[y].length-1;x++) {
    const a=vertices[y][x], b=vertices[y][x+1], c=vertices[y+1][x], d=vertices[y+1][x+1];
    // Differentiate the bilinear height surface at the center; units are metres/metre.
    const slopeDeg = [a,b,c,d].some((z)=>z===null) ? null
      : Math.atan(Math.hypot((b+d-a-c)/(2*meta.spacingM),(c+d-a-b)/(2*meta.spacingM))) * 180/Math.PI;
    const wet = 116 - 16*Math.abs(y-3) + 8*(x%3);
    const rainfallMm = id==="dry-demo" ? 18+3*x+2*y
      : id==="gapped-demo" && (x<2 || y>4) ? null : wet;
    let diagnostic = "unassessed";
    if (slopeDeg!==null && rainfallMm!==null) {
      const steep = slopeDeg>=meta.demoThresholds.slopeDeg, wetEnough = rainfallMm>=meta.demoThresholds.rainfallMm;
      diagnostic=steep ? (wetEnough?"both":"slope-only") : (wetEnough?"rain-only":"neither");
    }
    counts[diagnostic]++;
    tiles.push({x,y,slopeDeg,rainfallMm,diagnostic,missingTerrain:slopeDeg===null,missingRain:rainfallMm===null});
  }
  return {...meta,id,vertices,tiles,counts};
}
