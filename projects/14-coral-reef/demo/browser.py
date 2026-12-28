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
        def route(r):
            if not r.request.url.startswith(url.split('/projects')[0]+'/'):
                errors.append('external')
                return r.abort()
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
        status=loc('#summary')
        end,site=loc('#window'),loc('#site')
        one,two='2025-07-07','2025-07-14'
        def cleared():
            assert not loc('#plot > *,#rows tr').count()
        expect(status).to_contain_text(one)
        assert loc('#rows td:nth-child(3)').all_text_contents()[:2]==['0.0','0.0']
        for date,values in [(one,['2.9','3.0','0.6','0.3']),(two,['5.2',None,'5.5','1.8'])]:
            end.select_option(date)
            expect(status).to_contain_text(date)
            for key,total in zip(['inner','rim','channel','slope'],values):
                site.select_option(key)
                expect(loc('#plot circle')).to_have_count(4)
                expect(loc('#rows tr')).to_have_count(7)
                chosen=loc('circle[stroke="#fff"]')
                assert chosen.get_attribute('data-id')==key
                if total:
                    expect(status).to_contain_text('7/7 valid days')
                    expect(status).to_contain_text('excess '+total)
                else:
                    expect(status).to_contain_text('6/7 valid days')
                    expect(status).to_contain_text('withheld')
                    assert chosen.get_attribute('fill')=='#989caa'
                    assert loc('#rows tr:nth-child(4) td').all_text_contents()==['2025-07-11','\u2014','\u2014','masked']
                    page.screenshot(path='../Reef29.png',full_page=True)
            print('PASS',date,'four sites, seven days, selection, QA and totals',values)
        before=loc('#plot polygon').get_attribute('points')
        rows=loc('#rows').inner_text()
        loc('#az').press('ArrowRight')
        assert loc('#plot polygon').get_attribute('points')!=before and rows==loc('#rows').inner_text()
        print('PASS keyboard rotates only map')
        def hold():
            page.evaluate('()=>{window.hold=true;window.ready=new Promise(r=>window.notify=r)}')
        hold()
        end.select_option(one)
        page.evaluate('()=>window.ready')
        cleared()
        end.select_option(two)
        expect(status).to_contain_text(two)
        assert page.evaluate('release();old.aborted')
        expect(status).to_contain_text(two)
        print('PASS pending cleared, stale response aborted')
        page.goto(url+'index.html')
        def session(version):
            page.evaluate("v=>dispatchEvent(new CustomEvent('cortex:session',{detail:v?{identityVersion:v,expiresAtMs:Date.now()+60000}:null}))",version)
        expect(status).to_contain_text('sign-in')
        cleared()
        session(1)
        expect(status).to_contain_text(one)
        site.select_option('rim')
        session(1)
        expect(status).to_contain_text('Outer Rim')
        hold()
        end.select_option(two)
        page.evaluate('()=>window.ready')
        session(2)
        expect(status).to_contain_text('Inner Shelf')
        assert page.evaluate('release();old.aborted')
        assert end.input_value()==one and site.input_value()=='inner'
        print('PASS hosted gate, renewal and identity switch')
        page.clock.fast_forward(61000)
        expect(status).to_contain_text('sign-in')
        cleared()
        session(3)
        expect(status).to_contain_text(one)
        session(None)
        cleared()
        print('PASS expiry and logout')
        for code in [401,404,503,200]:
            fault=None
            session(4)
            expect(status).to_contain_text(one)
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
