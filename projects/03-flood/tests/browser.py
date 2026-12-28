"""Edge smoke with only the ephemeral local handler allowed."""
import subprocess
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
output = Path(sys.argv[1] if len(sys.argv)>1 else '.')
server = subprocess.Popen(['node','dev.mjs','--ephemeral'],cwd=root,stdout=subprocess.PIPE,text=True)
try:
    origin=server.stdout.readline().strip()
    assert origin.startswith('http://127.0.0.1:')
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',headless=True,args=[
            '--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
        ctx=browser.new_context(service_workers='block',viewport={'width':1280,'height':930})
        errors=[]
        calls=[]
        def route(r):
            url=r.request.url
            if not url.startswith(origin+'/'):
                errors.append('unexpected host')
                r.abort()
                return
            if '/api/' in url:
                calls.append(url)
            r.continue_()
        ctx.route('**/*',route)
        ctx.add_init_script("""
          window.violations=[];
          document.addEventListener('securitypolicyviolation',e=>violations.push(e.effectiveDirective));
          const original=fetch;
          window.fetch=async (url,options)=>{
            const result=await original(url,options);
            if(!url.includes('/extent?'))return result;
            if(window.pauseNext){
              window.pauseNext=false;
              const body=await result.json();
              return new Promise(resolve=>{
                window.finish=()=>resolve(Response.json(body));
                window.oldSignal=options.signal;
              });
            }
            if(!window.scenario)return result;
            const body=await result.json();
            if(scenario==='multiple'){
              const extra=structuredClone(body.features[0]);
              extra.id='second';
              extra.geometry.coordinates[0].forEach(p=>p[0]+=0.09);
              body.features.push(extra);
            }else if(scenario==='malformed'){
              body.features[0].geometry.coordinates[0][0]=[0,0];
            }else{
              body.features=[];
              body.metadata.availability=scenario;
            }
            return Response.json(body);
          };
        """)
        page=ctx.new_page()
        page.on('pageerror',lambda e:errors.append(str(e)[:100]))
        page.goto(origin)
        status=page.locator('#status')
        paths=page.locator('#extent path')
        rows=page.locator('#rows tr')
        date=page.get_by_label('Demo scene')
        mode=page.get_by_label('Data mode')
        button=page.get_by_role('button',name='Reload')
        expect(page.get_by_role('img',name='Projected 3D regional grid')).to_be_visible()
        expect(status).to_contain_text('demo-01')
        assert len(calls)==2 and '/events?' in calls[0] and '/extent?' in calls[1]
        for i in range(1,4):
            scene=f'demo-0{i}'
            if i>1:
                date.select_option(scene)
            expect(status).to_contain_text(scene)
            expect(rows).to_have_count(1)
            expect(paths).to_have_attribute('data-id',scene)
            expect(rows).to_contain_text(scene)
            assert paths.evaluate('p=>p.getBBox().width>30 && p.getBBox().height>10')
            assert page.locator('#time').inner_text().startswith(f'2024-07-{12+i*3}')
            if i==2:
                page.screenshot(path=output/'Flood18-demo.png',full_page=True)
        for label in ['Map pitch','Map bearing']:
            before=paths.get_attribute('d')
            page.get_by_label(label).press('ArrowRight')
            assert paths.get_attribute('d')!=before
        print('PASS real HTTP, 3 synthetic timestamps, SVG/table match and keyboard projection')
        page.evaluate('window.pauseNext=true')
        date.select_option('demo-01')
        page.wait_for_function('()=>!!window.finish')
        expect(paths).to_have_count(0)
        expect(rows).to_have_count(0)
        date.select_option('demo-02')
        expect(status).to_contain_text('demo-02')
        assert page.evaluate('oldSignal.aborted')
        page.evaluate('finish()')
        page.wait_for_timeout(80)
        expect(paths).to_have_attribute('data-id','demo-02')
        before=len(calls)
        mode.select_option('historical')
        expect(status).to_contain_text('Historical mode unavailable')
        expect(paths).to_have_count(0)
        expect(rows).to_have_count(0)
        assert len(calls)==before+1 and calls[-1].endswith('mode=historical')
        print('PASS late response ignored and no historical fallback')
        mode.select_option('synthetic')
        expect(status).to_contain_text('demo-01')
        for scenario,message,count in [('multiple','2 illustrative',2),('empty','Valid empty',0),
                                       ('no-data','No usable data',0),('malformed','invalid',0)]:
            page.evaluate('s=>{window.scenario=s}',scenario)
            button.click()
            expect(status).to_contain_text(message)
            expect(paths).to_have_count(count)
            expect(rows).to_have_count(count)
            assert paths.evaluate_all('ps=>ps.map(p=>p.dataset.id)')==rows.evaluate_all(
                'rs=>rs.map(r=>r.cells[0].textContent)')
        assert not errors and not page.evaluate('violations'), errors
        print('PASS multiple polygons, empty, no-data, invalid geometry, zero external requests or CSP violations')
        # Serve the unchanged hosted HTML locally, without the preview marker.
        before=len(calls)
        page.route(origin+'/',lambda r:r.fulfill(path=root/'static/index.html'))
        page.reload()
        expect(status).to_contain_text('sign-in required')
        assert len(calls)==before
        page.clock.install()
        page.evaluate("window.dispatchEvent(new CustomEvent('cortex:session',{detail:{expiresAtMs:Date.now()+60000}}))")
        expect(status).to_contain_text('demo-01')
        page.clock.fast_forward(61000)
        expect(status).to_contain_text('Session expired')
        expect(paths).to_have_count(0)
        expect(rows).to_have_count(0)
        expect(button).to_be_disabled()
        assert not errors and not page.evaluate('violations')
        print('PASS hosted HTML blocks missing session and clears map/table on simulated expiry')
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
