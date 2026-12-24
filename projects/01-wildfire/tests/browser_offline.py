"""Offline Edge integration. All HTTP traffic is fulfilled locally or aborted."""
from pathlib import Path
from urllib.parse import urlsplit
import json
import os
import base64

from playwright.sync_api import sync_playwright

STATIC = Path(__file__).resolve().parents[1] / "src/wildfire_intelligence/static"
CATALOG = json.loads((STATIC / "map-coverage.json").read_text())
OUT = Path(os.environ.get("WF_EVIDENCE", "."))
ORIGIN = "https://fixture.invalid"
INIT = """
window.cortexWildfireHosted = true;
window.violations = [];
document.addEventListener('securitypolicyviolation', e=>violations.push(e.effectiveDirective));
window.cortexSupabase = {
  auth:{onAuthStateChange(fn){
    window.logoutFixture=()=>fn('SIGNED_OUT',null);
    fn('INITIAL_SESSION',{user:{id:'fixture',is_anonymous:false},expires_at:Date.now()/1000+3600});
    return {data:{subscription:{unsubscribe(){}}}};
  }},
  functions:{async invoke(name,opt){
    const region=name.split('=')[1];
    if(name!=='p01-wildfire?region='+region || opt.method!=='GET') throw Error();
    const points={IN:[[79,21],[88,25]],AU:[[142.5,-37.2],[143.2,-37.5]]}[region];
    return {data:{type:'FeatureCollection',features:points.map((coordinates,i)=>({
      type:'Feature',geometry:{type:'Point',coordinates},
      properties:{confidence_level:i?'low':'high',acquired_at_utc:'2025-01-01T10:00:00Z',frp_mw:6}
    })),metadata:{synthetic:true,region,source:'VIIRS_NOAA20_NRT',retrieved_at_utc:'2025-01-01T12:00:00Z'}}};
  }}
};
const localFetch=window.fetch;
window.fetch=async (url,opts)=>{
  if(!String(url).startsWith('https://gibs.earthdata.nasa.gov/')) return localFetch(url,opts);
  const canvas=document.createElement('canvas');
  canvas.width=256;canvas.height=256;
  const ctx=canvas.getContext('2d');
  if(!String(url).includes('Thermal')) {
    ctx.fillStyle='#384c30';ctx.fillRect(0,0,256,256);
    ctx.fillStyle='#fff';ctx.fillText('SYNTHETIC',8,28);
  }
  return new Response(await new Promise(r=>canvas.toBlob(r)),{headers:{'Content-Type':'image/png'}});
};
"""
# Count separated cyan marker clusters in the actual composited canvas screenshot.
PIXELS = """async b64=>{
 const img=new Image();img.src='data:image/png;base64,'+b64;await img.decode();
 const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
 const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
 const p=ctx.getImageData(0,0,c.width,c.height).data;
 const xs=new Set();
 for(let i=0;i<p.length;i+=4)
   if(p[i]<115&&p[i+1]>190&&p[i+2]>210)xs.add((i/4)%c.width);
 return [...xs].sort((a,b)=>a-b).filter((x,i,a)=>!i||x-a[i-1]>4).length;
}"""


def main():
    denied, errors = [], []

    def route(r):
        url = urlsplit(r.request.url)
        path = url.path.lstrip("/")
        if path == "api/v1/map-coverage":
            path = "map-coverage.json"
        file = (STATIC / path).resolve()
        if url.netloc == "fixture.invalid" and file.is_relative_to(STATIC) and file.is_file():
            r.fulfill(path=file)
        else:
            denied.append(url.path)
            r.abort()

    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge", headless=True, args=[
            "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
            "--disable-background-networking", "--host-resolver-rules=MAP * ~NOTFOUND"])
        ctx = browser.new_context(offline=True, service_workers="block",
                                  viewport={"width":1440,"height":1000})
        ctx.route("**/*", route)
        ctx.add_init_script(INIT)
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(e.stack[:500]))
        page.goto(ORIGIN+"/platform.html")
        for code in ("IN","AU"):
            preset = next(c for c in CATALOG["countries"] if c["code"] == code)
            if code == "AU":
                page.select_option("#country-select", "AU")
                page.click("#apply-scene")
            page.wait_for_function("day=>document.querySelector('#scene-day').textContent===day+' UTC' && /^(3D|2D)/.test(document.querySelector('#globe-mode').textContent)",arg=preset["verified_date"])
            print(code, page.inner_text("#scene-day"),page.inner_text("#globe-mode"),page.evaluate("violations"),errors,denied,flush=True)
            assert page.inner_text("#globe-mode").startswith("3D")
            canvas = page.locator("#globe canvas.cesium-widget-canvas, #globe .cesium-widget > canvas").first
            assert canvas.evaluate("c=>!!c.getContext('webgl2')")
            page.select_option("#firms-filter","all")
            page.click("#firms-load")
            for state, count in (("all",2),("high",1),("logout",0)):
                if state == "high":
                    page.select_option("#firms-filter","high")
                if state == "logout":
                    if code == "IN":
                        continue
                    page.evaluate("logoutFixture()")
                rows = page.locator("#firms-rows tr")
                assert rows.count() == count, page.inner_text("#firms-status")
                west,south,east,north = preset["bounds"]
                for row in rows.all():
                    cells = row.locator("td").all_text_contents()
                    assert west <= float(cells[2]) <= east and south <= float(cells[1]) <= north
                    if state == "high":
                        assert cells[3] == "high"
                for _ in range(10):
                    page.wait_for_timeout(250)
                    shot = canvas.screenshot(path=OUT/f"synthetic-{code}-{state}.png")
                    actual = page.evaluate(PIXELS,base64.b64encode(shot).decode())
                    if actual == count:
                        break
                print(code,state,"rows",count,"rendered cyan clusters",actual,flush=True)
                assert actual == count
        assert not denied and not errors and not page.evaluate("violations"), (denied,errors,page.evaluate("violations"))
        print("PASS: offline WebGL2, 0 CSP violations, 0 unexpected requests")
        browser.close()


if __name__ == "__main__":
    main()
