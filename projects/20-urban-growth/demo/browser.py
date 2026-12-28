from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import subprocess

server=subprocess.Popen(['node','dev.mjs','--test'],cwd=Path(__file__).parent,stdout=subprocess.PIPE,text=True)
try:
    url=server.stdout.readline().strip()
    assert url.startswith('http://127.0.0.1:')
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge',args=['--disable-background-networking'])
        page=browser.new_page(service_workers='block')
        page.set_default_timeout(5000)
        errors=[]
        fault=None
        calls=[]
        def route(r):
            if not r.request.url.startswith(url.split('/projects')[0]+'/'):
                errors.append('external')
                return r.abort()
            if "/api/" in r.request.url: calls.append(r.request.url)
            if fault and '/api/' in r.request.url:
                return r.fulfill(status=fault,body='',content_type='application/json')
            r.continue_()
        page.route('**/*',route)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.clock.install()
        page.add_init_script('''const orig=fetch;
          window.fetch=async (u,o)=>{
            const res=await orig(u,o);
            if(window.hold){
              window.hold=false;
              window.old=o.signal;
              await new Promise(r=>{window.release=r;window.notify()});
            }
            return res;
          }''')
        page.goto(url)
        loc=page.locator
        status=loc('#detail')
        picker=loc('#region')
        cell,layer=loc('#cell'),loc('#layer')
        def cleared():
            assert not loc('#plot > *,#rows tr,#metrics dd,#cell option').count() and not loc('#legend').text_content()
        expect(status).to_contain_text('Synthetic all')
        for name,n,net,excluded in [('all',48,9,2),('north',24,6,0),('south',24,3,2)]:
            if name!='all':picker.select_option(name)
            expect(status).to_contain_text('Synthetic '+name)
            expect(loc('#rows tr')).to_have_count(n)
            expect(loc('polygon[data-cell]')).to_have_count(n)
            assert loc('#cell option').count()==n
            assert loc('polygon[fill="#a5a5a5"]').count()==excluded
            assert loc('#rows td:nth-child(4)').all_text_contents().count('excluded')==excluded
            metrics=loc('#metrics').inner_text()
            assert f'+{net} ha' in metrics
            print('PASS',name,n,'cells, net',net,'excluded',excluded)
            if name=='all':
                count=len(calls)
                cell.select_option('5:3')
                expect(status).to_contain_text('excluded')
                assert loc('polygon[stroke=white]').get_attribute('data-cell')=='5:3'
                cell.select_option('4:1')
                expect(status).to_contain_text('persistent-built')
                page.screenshot(path='../Growth35.png',full_page=True)
                for key in ['before','after','lightsAfter']:
                    layer.select_option(key)
                    assert loc('#metrics').inner_text()==metrics
                assert loc('polygon[stroke=white]').get_attribute('fill')=='#a5a5a5'
                cell.select_option('2:0')
                expect(status).to_contain_text('20 \u2192 30')
                before=loc('polygon[stroke=white]').get_attribute('points')
                loc('#angle').press('ArrowRight')
                assert loc('polygon[stroke=white]').get_attribute('points')!=before
                layer.select_option('change')
                assert len(calls)==count
                print('PASS selection, unknown, light masks, metrics invariant and camera without refetch')
        page.evaluate('()=>{window.hold=true;window.ready=new Promise(r=>window.notify=r)}')
        picker.select_option('all')
        page.evaluate('()=>window.ready')
        cleared()
        picker.select_option('south')
        expect(status).to_contain_text('Synthetic south')
        assert page.evaluate('release();old.aborted')
        expect(loc('#rows tr')).to_have_count(24)
        print('PASS pending and stale cancellation')
        page.goto(url+'index.html')
        def session(version):
            page.evaluate("v=>dispatchEvent(new CustomEvent('cortex:session',{detail:v?{identityVersion:v,expiresAtMs:Date.now()+60000}:null}))",version)
        expect(status).to_contain_text('sign-in')
        page.evaluate("dispatchEvent(new CustomEvent('cortex:session',{detail:{expiresAtMs:Date.now()+60000}}))")
        cleared()
        session(1)
        expect(status).to_contain_text('Synthetic all')
        picker.select_option('south')
        expect(status).to_contain_text('Synthetic south')
        session(1)
        expect(status).to_contain_text('Synthetic south')
        session(2)
        expect(status).to_contain_text('Synthetic all')
        print('PASS identity required, renewal retains, account resets')
        page.clock.fast_forward(61000)
        expect(status).to_contain_text('sign-in')
        cleared()
        session(3)
        expect(status).to_contain_text('Synthetic all')
        session(None)
        cleared()
        print('PASS expiry and logout')
        for code in [401,503,200]:
            fault=None
            session(4)
            expect(status).to_contain_text('Synthetic all')
            fault=code
            loc('#reload').click()
            expect(status).to_contain_text('sign-in' if code==401 else 'unavailable')
            cleared()
            print('PASS empty HTTP',code,'no fallback')
        assert not errors,errors
        print('PASS no external attempts or page errors')
        browser.close()
finally:
    server.terminate()
    server.wait()
