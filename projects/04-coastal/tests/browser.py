"""Only the ephemeral preview server may receive browser requests."""
import subprocess
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1] if len(sys.argv)>1 else '.')
server=subprocess.Popen(['node','tests/adapter.mjs','--serve'],cwd=root,stdout=subprocess.PIPE,text=True)
try:
    origin=server.stdout.readline().strip()
    assert origin.startswith('http://127.0.0.1:')
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',headless=True,args=[
            '--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
        ctx=browser.new_context(service_workers='block',viewport={'width':1250,'height':1024})
        errors=[]
        calls=[]
        responses=[]
        scenario='ok'
        def route(r):
            url=r.request.url
            if not url.startswith(origin+'/'):
                errors.append('external request')
                return r.abort()
            if '/api/' in url:
                calls.append(url)
                return r.continue_(headers={'x-test-scenario':scenario})
            r.continue_()
        ctx.route('**/*',route)
        ctx.add_init_script("""
          window.violations=[];
          document.addEventListener('securitypolicyviolation',e=>violations.push(e.effectiveDirective));
          const original=fetch;
          window.fetch=async (url,options)=>{
            const response=await original(url,options);
            if(!url.includes('comparison?'))return response;
            if(window.delay){
              window.delay=false;
              const body=await response.json();
              return new Promise(resolve=>{
                window.oldSignal=options.signal;
                window.finish=()=>resolve(Response.json(body));
              });
            }
            if(window.corrupt){
              const body=await response.json();
              body.scenes[0].date='2024-08-25';
              return Response.json(body);
            }
            return response;
          };
        """)
        page=ctx.new_page()
        page.on('pageerror',lambda e:errors.append(str(e)[:100]))
        page.on('response',lambda r:responses.append((r.status,r.headers.get('x-test-adapter'))) if '/api/' in r.url else None)
        page.set_default_timeout(7000)
        page.goto(origin)
        status=page.get_by_role('status')
        baseline=page.get_by_label('Baseline',exact=True)
        selected=page.get_by_label('Comparison',exact=True)
        mode=page.get_by_label('Data mode')
        reload=page.get_by_role('button',name='Reload')
        marks=page.locator('#marks > *')
        rows=page.locator('#rows tr')
        def clear():
            expect(rows).to_have_count(0)
            expect(marks).to_have_count(0)
            expect(page.locator('#raw tr')).to_have_count(0)
            expect(page.locator('#baseline')).to_have_attribute('d','')
        def shifts():
            return rows.evaluate_all('rs=>rs.map(r=>r.cells[4].textContent)')
        expect(page.get_by_role('img',name='Perspective view of synthetic shoreline crossings')).to_be_visible()
        expect(page.get_by_role('table',name='Cross-shore measurements · synthetic metres')).to_be_visible()
        expect(status).to_contain_text('demo-a → demo-b')
        assert len(calls)==2 and 'scenes?' in calls[0] and 'comparison?' in calls[1]
        assert page.locator('#raw tr').evaluate_all('rs=>rs.map(r=>Array.from(r.cells,c=>c.textContent))')==[
            ['Baseline','demo-a','2024-01-18','0.30','DEMO-0','3.00'],
            ['Comparison','demo-b','2024-04-12','0.32','DEMO-0','4.00']]
        expect(page.locator('.notice')).to_contain_text('Invented metre grid')
        expect(page.locator('#raw').locator('..').locator('caption')).to_contain_text('Hand-authored')
        print('PASS synthetic grid provenance, raw A/B dates, tides 0.30/0.32 m, DEMO-0, sigma 3/4 m')
        assert shifts()==['+4.00','-3.00','+2.00']
        expect(marks).to_have_count(6)
        assert rows.evaluate_all('rs=>rs.every(r=>r.cells[5].textContent==="5.00")')
        for i in range(3):

            for k,role in enumerate(['baseline','selected']):
                mark=page.locator(f'#marks [data-id="T{i+1}"][data-role="{role}"]')
                expect(mark).to_be_visible()
                assert mark.evaluate("""(m,role)=>{
                  const p=m.transform.baseVal[0].matrix;
                  return document.getElementById(role).getAttribute('d').includes(p.e+' '+p.f)
                    || document.getElementById(role).isPointInStroke(new DOMPoint(p.e,p.f));
                }""",role)
        page.screenshot(path=out/'Coastal19-demo.png',full_page=True)
        for name in ['Map pitch','Map bearing']:
            before=page.locator('#baseline').get_attribute('d')
            page.get_by_label(name).press('ArrowRight')
            assert page.locator('#baseline').get_attribute('d')!=before
        print('PASS loopback UI, keyboard pitch/bearing, six on-line crossings, A to B +4/-3/+2 m, sigma 5 m each')
        baseline.select_option('demo-b')
        expect(status).to_contain_text('different scenes')
        clear()
        selected.select_option('demo-a')
        expect(status).to_contain_text('demo-b → demo-a')
        assert shifts()==['-4.00','+3.00','-2.00']
        baseline.select_option('demo-a')
        selected.select_option('demo-c')
        expect(status).to_contain_text('0.48 m')
        assert shifts()==['Unavailable']*3
        assert rows.evaluate_all('rs=>rs.every(r=>r.cells[6].textContent.includes("cutoff"))')
        page.screenshot(path=out/'Coastal19-withheld.png',full_page=True)
        print('PASS B to A -4/+3/-2 m, identical pair cleared and A to C withheld at 0.48 m')
        page.evaluate('window.delay=true')
        selected.select_option('demo-b')
        page.wait_for_function('()=>!!window.finish')
        expect(status).to_contain_text('Loading')
        clear()
        selected.select_option('demo-c')
        expect(status).to_contain_text('0.48 m')
        assert page.evaluate('oldSignal.aborted')
        page.evaluate('finish()')
        page.wait_for_timeout(80)
        expect(status).to_contain_text('0.48 m')
        page.evaluate('window.corrupt=true')
        reload.click()
        expect(status).to_contain_text('invalid')
        clear()
        before=len(calls)
        mode.select_option('historical')
        expect(status).to_contain_text('Historical data unavailable')
        assert len(calls)==before+1 and calls[-1].endswith('mode=historical')
        clear()
        assert not page.evaluate('violations')
        print('PASS loading cleared both tables and map, abort signal set, stale response ignored, date mismatch rejected, historical unavailable without fallback')
        page.route(origin+'/',lambda r:r.fulfill(path=root/'static/index.html'))
        before=len(calls)
        page.reload()
        expect(status).to_contain_text('sign-in required')
        assert len(calls)==before
        page.clock.install()
        login="window.dispatchEvent(new CustomEvent('cortex:session',{detail:{expiresAtMs:Date.now()+60000}}))"
        page.evaluate(login)
        expect(rows).to_have_count(3)
        page.clock.fast_forward(61000)
        expect(status).to_contain_text('expired')
        clear()
        page.evaluate(login)
        expect(rows).to_have_count(3)
        page.evaluate("window.dispatchEvent(new CustomEvent('cortex:session',{detail:null}))")
        clear()
        for scenario,code in [('unauthorized',401),('failure',503),('empty',502)]:
            before=len(calls)
            page.evaluate(login)
            expect(status).to_contain_text('sign-in required' if code==401 else 'invalid')
            clear()
            assert len(calls)==before+1 and responses[-1]==(code,'coastalRoute')
            print('PASS hosted',scenario,code,'no fallback or stale rows')
        scenario='ok'
        page.evaluate(login)
        expect(rows).to_have_count(3)
        scenario='failure'
        selected.select_option('demo-c')
        expect(status).to_contain_text('invalid')
        clear()
        assert responses[-1]==(503,'coastalRoute')
        assert all(name=='coastalRoute' for _,name in responses)
        print('PASS loaded comparison cleared on adapter failure. All API responses through coastalRoute.')
        assert not errors and not page.evaluate('violations'),errors
        print('PASS hosted HTML closed on missing session, expiry and logout. No external traffic or CSP violations.')
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
