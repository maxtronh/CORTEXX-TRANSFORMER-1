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
        status=loc('#summary')
        picker=loc('#stratum')
        layer=loc('#layer')
        def cleared():
            assert not loc('#plot > *,#rows tr').count() and not loc('#legend').text_content()
        expect(status).to_contain_text('4/7')
        for name,n,mean in [('all',7,'122.774194'),('west',4,'111.440000'),('east',3,'withheld')]:
            if name!='all':picker.select_option(name)
            expect(status).to_contain_text('Synthetic '+name)
            expect(status).to_contain_text(mean)
            expect(loc('#rows tr')).to_have_count(n)
            expect(loc('#plot text')).to_have_count(n)
            count=len(calls)
            summary=status.text_content()
            for key,label,missing in [('density','Dry aboveground biomass',['W3','E2','E3']),('heightM','Canopy height',['E2'])]:
                layer.select_option(key)
                expect(loc('#legend')).to_contain_text(label)
                assert status.text_content()==summary and 'Dry aboveground biomass' in summary
                ids=loc('#rows td:first-child').all_text_contents()
                assert len(ids)==len(set(ids))==n
                expect(loc('polygon[data-id]')).to_have_count(n)
                for point in ids:
                    color=loc(f'polygon[data-id="{point}"]').get_attribute('fill')
                    assert color==('#9295a4' if point in missing else '#9be5b5')
                if name=='all':
                    page.screenshot(path='../Forest34-'+key+'.png',full_page=True)
            before=loc('polygon').first.get_attribute('points')
            loc('#angle').press('ArrowRight')
            assert loc('polygon').first.get_attribute('points')!=before and len(calls)==count
            print('PASS',name,n,'rows, both layers and legend, biomass summary, keyboard without refetch')
        page.evaluate('()=>{window.hold=true;window.ready=new Promise(r=>window.notify=r)}')
        picker.select_option('all')
        page.evaluate('()=>window.ready')
        cleared()
        picker.select_option('east')
        expect(status).to_contain_text('1/3')
        assert page.evaluate('release();old.aborted')
        expect(loc('#rows tr')).to_have_count(3)
        print('PASS pending and stale cancellation')
        page.goto(url+'index.html')
        def session(version):
            page.evaluate("v=>dispatchEvent(new CustomEvent('cortex:session',{detail:v?{identityVersion:v,expiresAtMs:Date.now()+60000}:null}))",version)
        expect(status).to_contain_text('sign-in')
        page.evaluate("dispatchEvent(new CustomEvent('cortex:session',{detail:{expiresAtMs:Date.now()+60000}}))")
        cleared()
        session(1)
        expect(status).to_contain_text('4/7')
        picker.select_option('east')
        expect(status).to_contain_text('1/3')
        session(1)
        expect(status).to_contain_text('1/3')
        session(2)
        expect(status).to_contain_text('4/7')
        print('PASS identity required, renewal retains, account resets')
        page.clock.fast_forward(61000)
        expect(status).to_contain_text('sign-in')
        cleared()
        session(3)
        expect(status).to_contain_text('4/7')
        session(None)
        cleared()
        print('PASS expiry and logout')
        for code in [401,503,200]:
            fault=None
            session(4)
            expect(status).to_contain_text('4/7')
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
