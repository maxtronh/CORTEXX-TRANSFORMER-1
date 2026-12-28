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
        status=loc('#coverage')
        a,b=loc('#region'),loc('#date')
        common=loc('#common')
        polys=loc('#plot polygon')
        def cleared():
            assert not loc('#plot > *,#series tr').count()
        def tile(i):
            return loc(f'polygon[data-id="{i}"]')
        expect(status).to_contain_text('16/24')
        assert tile(12).get_attribute('data-state')=='zero'
        assert tile(2).get_attribute('data-state')=='masked'
        assert tile(5).get_attribute('data-state')!='excluded'
        white=tile(12).get_attribute('fill')
        count=len(calls)
        common.check()
        assert tile(5).get_attribute('data-state')=='excluded'
        assert len({white,tile(2).get_attribute('fill'),tile(5).get_attribute('fill')})==3
        before=tile(5).get_attribute('points')
        loc('#angle').press('ArrowRight')
        assert tile(5).get_attribute('points')!=before and len(calls)==count
        print('PASS distinct zero, masked, filtered and keyboard camera without refetch')
        page.screenshot(path='../Ocean31.png',full_page=True)
        for region,n,means in [('all',24,[-1.999038,.000098,1.904452,3.785386]),
                                ('north',12,[-5.189011,-2.592810,.004711,2.017020]),
                                ('south',12,[1.399716,2.762709,3.928528,5.669490])]:
            if a.input_value()!=region:a.select_option(region)
            expect(status).to_contain_text('Synthetic '+region)
            for checked in [False,True]:
                common.set_checked(checked)
                expect(polys).to_have_count(n)
                assert [float(x) for x in loc('#series td:last-child').all_text_contents()]==means
            print('PASS',region,n,'polygons both filters and four means')
        a.select_option('all')
        expect(status).to_contain_text('16/24')
        page.evaluate('()=>{window.hold=true;window.ready=new Promise(r=>window.notify=r)}')
        b.select_option('2025-02-15')
        page.evaluate('()=>window.ready')
        cleared()
        b.select_option('2025-04-15')
        expect(status).to_contain_text('2025-04-15')
        assert page.evaluate('release();old.aborted')
        assert tile(5).get_attribute('data-state')=='excluded'
        print('PASS pending and stale cancellation')
        page.goto(url+'index.html')
        def session(version):
            page.evaluate("v=>dispatchEvent(new CustomEvent('cortex:session',{detail:v?{identityVersion:v,expiresAtMs:Date.now()+60000}:null}))",version)
        expect(status).to_contain_text('sign-in')
        page.evaluate("dispatchEvent(new CustomEvent('cortex:session',{detail:{expiresAtMs:Date.now()+60000}}))")
        cleared()
        session(1)
        expect(status).to_contain_text('16/24')
        a.select_option('north')
        expect(status).to_contain_text('8/12')
        session(1)
        expect(status).to_contain_text('8/12')
        session(2)
        expect(status).to_contain_text('16/24')
        print('PASS identity required, renewal and account switch')
        page.clock.fast_forward(61000)
        expect(status).to_contain_text('sign-in')
        cleared()
        session(3)
        expect(status).to_contain_text('16/24')
        session(None)
        cleared()
        print('PASS expiry and logout')
        for code in [401,503,200]:
            fault=None
            session(4)
            expect(status).to_contain_text('16/24')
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
