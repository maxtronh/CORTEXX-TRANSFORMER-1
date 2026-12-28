"""Synthetic only. Block every origin except the temporary loopback adapter."""
from pathlib import Path
import json
import subprocess
import sys
from playwright.sync_api import sync_playwright, expect

bundle=Path(sys.argv[1]).resolve()
out=Path(sys.argv[2]).resolve()
packets=json.loads(bundle.read_bytes())
root=Path(__file__).resolve().parents[1]
server=subprocess.Popen(['node','dev.mjs',str(bundle),'--test-loopback'],cwd=root,
                        stdout=subprocess.PIPE,text=True)
try:
    origin=server.stdout.readline().strip()
    assert origin.startswith('http://127.0.0.1:')
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',headless=True,args=[
            '--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
        ctx=browser.new_context(service_workers='block',viewport={'width':1320,'height':1050})
        errors=[]
        calls=[]
        scenario='ok'
        def route(r):
            url=r.request.url
            if not url.startswith(origin+'/'):
                errors.append('external attempt')
                return r.abort()
            if '/api/' in url:
                calls.append(url)
                return r.continue_(headers={'x-test-case':scenario})
            r.continue_()
        ctx.route('**/*',route)
        ctx.add_init_script("""
          window.violations=[];
          document.addEventListener('securitypolicyviolation',e=>violations.push(e.effectiveDirective));
          const original=fetch;
          window.fetch=async(url,options)=>{
            const r=await original(url,options);
            if(window.delay){
              window.delay=false;
              const body=await r.json();
              return new Promise(resolve=>{
                window.finish=()=>resolve(Response.json(body));
                window.oldSignal=options.signal;
              });
            }
            if(window.wrongDate){
              const body=await r.json();
              body.packet.date='2025-05-12';
              return Response.json(body);
            }
            return r;
          };
        """)
        page=ctx.new_page()
        page.set_default_timeout(7000)
        page.on('pageerror',lambda e:errors.append(str(e)[:100]))
        page.goto(origin)
        status=page.get_by_role('status')
        date=page.locator('#date')
        rows=page.locator('#rows tr')
        columns=page.locator('#columns rect')
        button=page.get_by_role('button',name='Load map')
        def empty():
            expect(rows).to_have_count(0)
            expect(columns).to_have_count(0)
            expect(page.locator('#summary')).to_be_empty()
        expect(page.get_by_role('img',name='3D perspective view of the synthetic heat grid')).to_be_visible()
        expect(page.get_by_role('table')).to_be_visible()
        for d in ['all','2024-05-04','2025-05-12','2026-05-09']:
            if d!='all':
                date.select_option(d)
            expect(status).to_contain_text('synthetic · '+d)
            ids=[c['id'] for c in packets[d]['cells']]
            assert rows.evaluate_all('rs=>rs.map(r=>r.dataset.cell)')==ids
            assert sorted(columns.evaluate_all('cs=>cs.map(c=>c.dataset.cell)'))==sorted(ids)
            assert columns.evaluate_all('cs=>cs.every(c=>c.getBBox().height>0)')
            expect(page.locator('#summary')).to_contain_text('Unweighted')
            print('PASS HTTP fixture',d,len(ids),'column and table IDs agree')
            if d=='all':
                page.screenshot(path=out/'UrbanHeat20-surface.png')
        page.locator('#metric').select_option('mean_uhi_delta_c')
        assert rows.evaluate_all("""rs=>['+','-'].every(sign=>rs.some(r=>r.cells[2].textContent.startsWith(sign)))""")
        for label in ['Map pitch','Map bearing']:
            x=columns.first.get_attribute('x')
            page.get_by_label(label).press('ArrowRight')
            assert x!=columns.first.get_attribute('x')
        page.screenshot(path=out/'UrbanHeat20-anomaly.png')
        print('PASS signed anomalies, keyboard pitch and bearing')
        page.evaluate('window.delay=true')
        date.select_option('2024-05-04')
        page.wait_for_function('()=>!!window.finish')
        empty()
        date.select_option('2025-05-12')
        expect(status).to_contain_text('2025-05-12')
        assert page.evaluate('oldSignal.aborted')
        page.evaluate('finish()')
        page.wait_for_timeout(80)
        expect(rows).to_have_count(62)
        page.evaluate('window.wrongDate=true')
        date.select_option('all')
        expect(status).to_contain_text('invalid')
        empty()
        assert not page.evaluate('violations')
        print('PASS stale date aborted, late response ignored, wrong date rejected')
        before=len(calls)
        page.goto(origin+'/static/heat-map.html')
        def choose(packet):
            page.locator('#file').set_input_files(dict(name='test.json',mimeType='application/json',
                                                        buffer=json.dumps(packet).encode()))
        data=packets['all']
        choose(data)
        expect(rows).to_have_count(63)
        choose(dict(data,cells=[]))
        expect(status).to_contain_text('No usable')
        expect(columns).to_have_count(0)
        c=data['cells'][0]
        choose(dict(data,cells=[dict(c,mean_lst_c=0),dict(c,id='missing',mean_lst_c=None,
                    valid_scenes=0,mean_uhi_delta_c=None)]))
        expect(columns).to_have_count(1)
        expect(rows.first).to_contain_text('0.00')
        expect(rows.last).to_contain_text('Missing')
        choose(dict(data,cells=[dict(c,hotspot=1)]))
        expect(status).to_contain_text('invalid')
        empty()
        assert len(calls)==before and not page.evaluate('violations')
        print('PASS file-only, zero vs missing, empty set, bad hotspot, no uploads')
        page.goto(origin+'/heat-map.html')
        expect(status).to_contain_text('sign-in required')
        assert len(calls)==before
        page.clock.install()
        login="window.dispatchEvent(new CustomEvent('cortex:session',{detail:{expiresAtMs:Date.now()+60000}}))"
        page.evaluate(login)
        expect(rows).to_have_count(63)
        page.clock.fast_forward(61000)
        expect(status).to_contain_text('expired')
        empty()
        page.evaluate(login)
        expect(rows).to_have_count(63)
        page.evaluate('window.delay=true')
        button.click()
        page.wait_for_function('()=>!!window.finish')
        page.evaluate("window.dispatchEvent(new CustomEvent('cortex:session',{detail:null}))")
        assert page.evaluate('oldSignal.aborted')
        page.evaluate('finish()')
        empty()
        for scenario,message in [('denied','sign-in required'),('failure','invalid')]:
            before=len(calls)
            page.evaluate(login)
            expect(status).to_contain_text(message)
            empty()
            assert len(calls)==before+1
        assert not errors and not page.evaluate('violations'),errors
        print('PASS hosted startup, expiry, logout abort, 401/503 no fallback, zero external attempts/CSP violations')
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
