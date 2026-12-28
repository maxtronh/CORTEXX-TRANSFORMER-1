"""Run from repo root. Argument is the shared local cesium-1.148.1 directory."""
import base64
import json
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

base = Path(__file__).resolve().parents[1]
vendor = Path(sys.argv[1]).resolve()
out = Path(sys.argv[2]).resolve()
query = 'preset=nagpur&start=2024-08-01&end=2024-08-03'
node = """
import {preview} from './fixture.mjs';
for(const path of ['presets','weather?'+process.argv[1]])
  console.log(JSON.stringify(await (await preview(new Request('https://fixture.invalid/'+path))).json()));
"""
presets, weather = map(json.loads,subprocess.check_output(
    ['node','--input-type=module','-e',node,query],cwd=base).decode().splitlines())


def run(browser, flat):
    errors=[]
    def serve(route):
        u=urlsplit(route.request.url)
        path=u.path
        if u.netloc!='fixture.invalid':
            errors.append('external request')
            return route.abort()
        if path=='/api/p02-agriculture/presets':
            return route.fulfill(json=presets)
        if path=='/api/p02-agriculture/weather' and u.query==query:
            return route.fulfill(json=weather)
        if path.startswith('/cesium-1.148.1/'):
            file=(vendor/path.split('/',2)[2]).resolve()
            assert file.is_relative_to(vendor)
        elif path in ['/','/static/app.js','/static/app.css']:
            file=base/('static/index.html' if path=='/' else path[1:])
        else:
            errors.append(path)
            return route.abort()
        if path=='/':
            html=file.read_text(encoding='utf8').replace('<html ', '<html data-preview="synthetic" ')
            return route.fulfill(body=html,content_type='text/html; charset=utf-8')
        return route.fulfill(path=file)

    context=browser.new_context(offline=True,service_workers='block')
    context.route('**/*',serve)
    context.add_init_script("""
      window.violations=[];
      document.addEventListener('securitypolicyviolation',e=>violations.push(e.effectiveDirective));
      const original=window.fetch;
      window.fetch=(url,opt)=>{
        if(window.blockWeather&&url.includes('/weather?'))
          return new Promise(resolve=>{window.finish=()=>resolve(Response.json(window.late));window.oldSignal=opt.signal});
        return original(url,opt);
      };
    """)
    if flat:
        context.add_init_script("window.restoreGL=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=()=>null;")
    page=context.new_page()
    page.on('pageerror',lambda e:errors.append(str(e)[:100]))
    page.goto('https://fixture.invalid/')
    page.wait_for_function("()=>/^(2D|3D)/.test(document.querySelector('#map-status').textContent)")
    print(page.inner_text('#map-status'),flush=True)
    if flat:
        assert page.is_visible('#flat') and not page.is_visible('#globe')
        page.locator('#flat').screenshot(path=out/'Nagpur-2D.png')
        page.evaluate('()=>{HTMLCanvasElement.prototype.getContext=restoreGL;}')
        page.click('#retry-map')
        page.wait_for_function("()=>document.querySelector('#map-status').textContent.startsWith('3D')")
        assert page.locator('#globe .cesium-widget > canvas').first.evaluate("c=>!!c.getContext('webgl2')")
        print('PASS WebGL2 recovery after forced 2D fallback')
    else:
        assert page.is_visible("#globe"),(errors,page.evaluate("violations"))
        canvas=page.locator('#globe .cesium-widget > canvas').first
        assert canvas.evaluate("c=>!!c.getContext('webgl2')")
        for _ in range(12):
            page.wait_for_timeout(250)
            image=canvas.screenshot(path=out/'Nagpur-3D.png')
            pixels=page.evaluate("""async b=>{
              const img=new Image();img.src='data:image/png;base64,'+b;await img.decode();
              const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
              const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
              const p=ctx.getImageData(0,0,c.width,c.height).data;
              let count=0;
              for(let i=0;i<p.length;i+=4)
                if(p[i]>95&&p[i]<155&&p[i+1]>225&&p[i+2]>180&&p[i+2]<240)count++;
              return count;
            }""",base64.b64encode(image).decode())
            if pixels>20:break
        print('WebGL2 aquamarine pixels',pixels)
        assert pixels>20
    page.click('#load')
    page.wait_for_selector('#rows tr')
    assert page.locator('#rows tr').count()==3
    assert page.locator('#rows tr').first.locator('td').all_text_contents()==['2024-08-01','26.51','0']
    assert page.locator('#rows tr').nth(1).locator('td').all_text_contents()[1:]==['Unavailable']*2
    page.evaluate("data=>{window.late=data;window.blockWeather=true}",weather)
    page.click('#load')
    page.fill('#end','2024-08-04')
    assert page.evaluate('oldSignal.aborted')
    page.evaluate('finish()')
    page.wait_for_timeout(80)
    assert page.locator('#rows tr').count()==0
    page.evaluate("window.dispatchEvent(new CustomEvent('cortex:session',{detail:null}))")
    assert page.is_disabled('#load')
    assert not page.evaluate("violations") and not errors, (page.evaluate("violations"),errors)
    print('PASS synthetic zero/missing, stale cancellation, logout, zero external requests and CSP violations')
    context.close()


with sync_playwright() as pw:
    browser=pw.chromium.launch(channel='msedge',headless=True,args=[
        '--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking',
        '--host-resolver-rules=MAP * ~NOTFOUND'])
    run(browser,False)
    run(browser,True)
    browser.close()
