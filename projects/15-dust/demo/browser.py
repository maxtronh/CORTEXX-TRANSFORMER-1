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
        status=loc('#shift')
        wind=loc('#wind')
        a,b=loc('#earlier'),loc('#later')
        shown=loc('#shown')
        def cleared():
            assert not loc('#plot > *,#rows tr').count() and not wind.text_content()
        def grid(n,missing):
            expect(loc('#rows tr')).to_have_count(35)
            assert loc('#rows td:last-child').all_text_contents().count('Yes')==n
            assert loc('#plot polygon[fill="#9297a2"]').count()==missing
        expect(status).to_contain_text('22.724526 km east and 5.306605 km north')
        grid(29,3)
        expect(wind).to_contain_text('6 m/s east, 1 m/s north')
        print('PASS a-b 35 rows, 29 shared, shift and later wind')
        count=len(calls)
        shown.select_option('first')
        expect(wind).to_contain_text('9 m/s east, 2 m/s north')
        poly=loc('polygon').first
        before=poly.get_attribute('points')
        loc('#angle').press('ArrowRight')
        assert poly.get_attribute('points')!=before and len(calls)==count
        page.screenshot(path='../Dust30.png',full_page=True)
        print('PASS earlier wind and keyboard camera without refetch')
        shown.select_option('second')
        b.select_option('c')
        for key in ['a','b']:
            if key=='b': a.select_option(key)
            expect(status).to_contain_text(key+' to c')
            expect(status).to_contain_text('withheld')
            expect(wind).to_contain_text('13/35 valid / no wind')
            grid(12,22)
            print('PASS',key,'to c withheld, 12 shared and no wind')
        b.select_option('a')
        expect(status).to_contain_text('time order')
        cleared()
        a.select_option('a')
        b.select_option('b')
        expect(status).to_contain_text('29/35')
        def hold():
            page.evaluate('()=>{window.hold=true;window.ready=new Promise(r=>window.notify=r)}')
        hold()
        b.select_option('c')
        page.evaluate('()=>window.ready')
        cleared()
        b.select_option('b')
        expect(status).to_contain_text('29/35')
        assert page.evaluate('release();old.aborted')
        grid(29,3)
        print('PASS invalid, pending and stale cancellation')
        page.goto(url+'index.html')
        def session(version):
            page.evaluate("v=>dispatchEvent(new CustomEvent('cortex:session',{detail:v?{identityVersion:v,expiresAtMs:Date.now()+60000}:null}))",version)
        expect(status).to_contain_text('sign-in')
        page.evaluate("dispatchEvent(new CustomEvent('cortex:session',{detail:{expiresAtMs:Date.now()+60000}}))")
        cleared()
        session(1)
        expect(status).to_contain_text('29/35')
        b.select_option('c')
        expect(status).to_contain_text('12/35')
        session(1)
        expect(status).to_contain_text('12/35')
        session(2)
        expect(status).to_contain_text('29/35')
        print('PASS identity required, renewal and account switch')
        page.clock.fast_forward(61000)
        expect(status).to_contain_text('sign-in')
        cleared()
        session(3)
        expect(status).to_contain_text('29/35')
        session(None)
        cleared()
        print('PASS expiry and logout')
        for code in [401,503,200]:
            fault=None
            session(4)
            expect(status).to_contain_text('29/35')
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
