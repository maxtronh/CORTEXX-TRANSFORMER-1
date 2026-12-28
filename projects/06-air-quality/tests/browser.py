"""Edge with HTTP restricted to the local synthetic adapter."""
from pathlib import Path
import subprocess
import sys
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1] if len(sys.argv)>1 else '.')
server=subprocess.Popen(['node','dev.mjs','--test-loopback'],cwd=root,stdout=subprocess.PIPE,text=True)
try:
    origin=server.stdout.readline().strip()
    assert origin.startswith('http://127.0.0.1:')
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',headless=True,args=[
            '--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
        ctx=browser.new_context(service_workers='block',viewport={'width':1280,'height':1024})
        errors=[]
        calls=[]
        case='ok'
        def route(r):
            url=r.request.url
            if not url.startswith(origin+'/'):
                errors.append('unexpected origin')
                return r.abort()
            if '/api/' in url:
                calls.append(url)
                return r.continue_(headers={'x-test-case':case})
            r.continue_()
        ctx.route('**/*',route)
        ctx.add_init_script("""
          window.violations=[];
          document.addEventListener('securitypolicyviolation',e=>violations.push(e.effectiveDirective));
          const original=fetch;
          window.fetch=async(url,options)=>{
            const response=await original(url,options);
            if(window.delay){
              window.delay=false;
              const body=await response.json();
              return new Promise(resolve=>{
                window.finish=()=>resolve(Response.json(body));
                window.oldSignal=options.signal;
              });
            }
            return response;
          };
        """)
        page=ctx.new_page()
        page.set_default_timeout(8000)
        page.on('pageerror',lambda e:errors.append(str(e)[:100]))
        page.goto(origin)
        status=page.get_by_role('status')
        date=page.locator('#date')
        layer=page.locator('#layer')
        mode=page.get_by_label('Data mode')
        reload=page.get_by_role('button',name='Reload')
        marks=page.locator('#scene [data-id]')
        def empty():
            for key in ['#scene > *','#cells tr','#pairs tr']:
                expect(page.locator(key)).to_have_count(0)
            expect(page.locator('#legend')).to_be_empty()
        def compare(key):
            layer.select_option(key)
            expect(marks).to_have_count(9 if key=='aod' else 4)
            props=marks.evaluate_all("""ms=>ms.map(m=>[m.dataset.id,m.dataset.value]).sort()""")
            assert marks.evaluate_all('ms=>ms.every(m=>m.getBBox().width>0&&m.getBBox().height>0)')
            rows=page.locator('#cells tr' if key=='aod' else '#pairs tr')
            values=rows.evaluate_all("""(rs,k)=>rs.map(r=>{
              const v=r.cells[k].textContent;
              return [r.cells[0].textContent,['Missing','Screened'].includes(v)?'missing':v];
            }).sort()""",2)
            assert props==values,(props,values)
        expect(page.get_by_role('img',name='Perspective map of a synthetic station grid in Central India')).to_be_visible()
        for i,d in enumerate(['2025-11-04','2025-11-05','2025-11-06']):
            if i:
                date.select_option(d)
            expect(status).to_contain_text(d)
            expect(status).to_contain_text(['8/9','8/9','7/9'][i]+' fixture cells')
            expect(status).to_contain_text(['4/4','3/4','4/4'][i]+' fixture monitors')
            expect(status).to_contain_text(['2','1','1'][i]+' paired')
            compare('aod')
            expect(page.locator('#legend')).to_contain_text('dimensionless at 550 nm')
            expect(page.locator('#cells tr').first).to_contain_text(d+'T06:20:00Z')
            if i==0:
                page.screenshot(path=out/'AirQuality21-AOD.png',full_page=True)
            compare('pm25')
            expect(page.locator('#legend')).to_contain_text('µg/m³, hourly average')
            expect(page.locator('#pairs tr').first).to_contain_text('[06:00, 07:00)')
            expect(page.locator('#pairs tr').last).to_contain_text('Outside fixture grid')
            if i==1:
                expect(page.locator('#pairs')).to_contain_text('Missing monitor value')
                expect(page.locator('#pairs')).to_contain_text('Satellite retrieval screened')
                page.screenshot(path=out/'AirQuality21-PM25.png',full_page=True)
            else:
                expect(page.locator('#pairs')).to_contain_text('Retrieval outside monitor averaging interval')
            print('PASS',d,'9 AOD and 4 PM2.5 SVG values match tables, units, intervals and counts')
        for label in ['Map pitch','Map bearing']:
            before=marks.first.get_attribute('points')
            page.get_by_label(label).press('ArrowRight')
            assert marks.first.get_attribute('points')!=before
        print('PASS keyboard pitch and bearing')
        page.evaluate('window.delay=true')
        date.select_option('2025-11-04')
        page.wait_for_function('()=>!!window.finish')
        empty()
        date.select_option('2025-11-05')
        expect(status).to_contain_text('2025-11-05')
        assert page.evaluate('oldSignal.aborted')
        page.evaluate('finish()')
        page.wait_for_timeout(80)
        expect(status).to_contain_text('2025-11-05')
        before=len(calls)
        mode.select_option('observed')
        expect(status).to_contain_text('Observed data unavailable')
        empty()
        assert len(calls)==before+1 and calls[-1].endswith('mode=observed')
        print('PASS stale response ignored, observed unavailable without fixture fallback')
        case='zero'
        mode.select_option('synthetic')
        expect(status).to_contain_text('9/9')
        for k in ['aod','pm25']:
            compare(k)
            assert marks.evaluate_all('ms=>ms.every(m=>m.dataset.value==="0")')
        case='missing'
        reload.click()
        expect(status).to_contain_text('0/9')
        expect(status).to_contain_text('0/4')
        for k in ['aod','pm25']:
            compare(k)
            assert marks.evaluate_all('ms=>ms.every(m=>m.dataset.value==="missing")')
        assert not page.evaluate('violations')
        print('PASS zero vs all-screened grid and missing stations')
        before=len(calls)
        case='ok'
        page.goto(origin+'/hosted')
        expect(status).to_contain_text('sign-in required')
        assert len(calls)==before
        page.clock.install()
        login="window.dispatchEvent(new CustomEvent('cortex:session',{detail:{expiresAtMs:Date.now()+60000}}))"
        page.evaluate(login)
        expect(status).to_contain_text('8/9')
        page.clock.fast_forward(61000)
        expect(status).to_contain_text('expired')
        empty()
        page.evaluate(login)
        expect(status).to_contain_text('8/9')
        page.evaluate('window.delay=true')
        reload.click()
        page.wait_for_function('()=>!!window.finish')
        page.evaluate("window.dispatchEvent(new CustomEvent('cortex:session',{detail:null}))")
        assert page.evaluate('oldSignal.aborted')
        page.evaluate('finish()')
        empty()
        print('PASS hosted startup closed, expiry and logout cancel delayed work')
        for failure,code in [('denied',401),('failure',503),('empty',502),('units',502)]:
            case='ok'
            page.evaluate(login)
            expect(status).to_contain_text('8/9')
            case=failure
            before=len(calls)
            with page.expect_response(lambda r:'/api/' in r.url) as result:
                reload.click()
            assert result.value.status==code
            expect(status).to_contain_text('sign-in required' if code==401 else 'invalid')
            empty()
            assert len(calls)==before+1
            print('PASS',failure,code,'cleared all results, no fallback')
        assert not errors and not page.evaluate('violations'),errors
        print('PASS no external attempts, JS errors or CSP violations')
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
