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
        status=loc('#status')
        a,b,site=loc('#track'),loc('#date'),loc('#site')
        def cleared():
            assert not loc('#plot > *,#rows tr').count() and not loc('#caption').text_content()
        def grid():
            expect(loc('#plot circle')).to_have_count(5)
            expect(loc('#rows tr')).to_have_count(4)
            assert loc('circle[stroke="white"]').get_attribute('data-id')==site.input_value()
        expect(status).to_contain_text('2025-03-09')
        grid()
        assert loc('#rows td:nth-child(4)').all_text_contents()==['0','-4','-8','-9']
        print('PASS ascending default P1 history and five markers')
        count=len(calls)
        site.select_option('P4')
        before=loc('polygon').get_attribute('points')
        loc('#angle').press('ArrowRight')
        assert loc('polygon').get_attribute('points')!=before and len(calls)==count
        grid()
        print('PASS keyboard and point selection without refetch')
        b.select_option('2025-02-25')
        expect(status).to_contain_text('2025-02-25')
        assert loc('circle[fill="#a0a3ad"]').count()==1
        assert loc('tr[aria-current=date] td').all_text_contents()==['2025-02-25','2','0.59','\u2014','pixel coherence below fixture gate']
        page.screenshot(path='../Subsidence33.png',full_page=True)
        print('PASS P4 individual failure retains original')
        a.select_option('descending')
        expect(status).to_contain_text('reference failed')
        grid()
        assert loc('circle[fill="#a0a3ad"]').count()==5
        site.select_option('R0')
        assert loc('tr[aria-current=date] td').all_text_contents()==['2025-02-25','0','0.52','\u2014','reference failed fixture gate']
        page.screenshot(path='../Subsidence33-reference.png',full_page=True)
        print('PASS descending reference failure with five grey markers')
        page.evaluate('()=>{window.hold=true;window.ready=new Promise(r=>window.notify=r)}')
        b.select_option('2025-03-09')
        page.evaluate('()=>window.ready')
        cleared()
        b.select_option('2025-02-01')
        expect(status).to_contain_text('2025-02-01')
        assert page.evaluate('release();old.aborted')
        assert loc('circle[fill="#8ae4c1"]').count()==5
        print('PASS pending and stale cancellation, five measured zeros')
        page.goto(url+'index.html')
        def session(version):
            page.evaluate("v=>dispatchEvent(new CustomEvent('cortex:session',{detail:v?{identityVersion:v,expiresAtMs:Date.now()+60000}:null}))",version)
        expect(status).to_contain_text('sign-in')
        page.evaluate("dispatchEvent(new CustomEvent('cortex:session',{detail:{expiresAtMs:Date.now()+60000}}))")
        cleared()
        session(1)
        expect(status).to_contain_text('ascending')
        a.select_option('descending')
        expect(status).to_contain_text('descending')
        session(1)
        expect(status).to_contain_text('descending')
        session(2)
        expect(status).to_contain_text('ascending')
        print('PASS identity required, renewal and account switch')
        page.clock.fast_forward(61000)
        expect(status).to_contain_text('sign-in')
        cleared()
        session(3)
        expect(status).to_contain_text('ascending')
        session(None)
        cleared()
        print('PASS expiry and logout')
        for code in [401,503,200]:
            fault=None
            session(4)
            expect(status).to_contain_text('ascending')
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
