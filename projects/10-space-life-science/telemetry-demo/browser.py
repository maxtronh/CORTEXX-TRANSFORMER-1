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
        a,b=loc('#a'),loc('#b')
        def check(mean,values):
            expect(status).to_contain_text(mean)
            expect(loc('#rack ellipse')).to_have_count(6)
            assert loc('#rows td:last-child').all_text_contents()==values
            for i,v in enumerate(values,1):
                color={'+':'#ffc082','-':'#90cbff','\u2014':'#9698a2'}[v[0]]
                assert loc(f'ellipse[data-id=R{i}]').get_attribute('fill')==color
            print('PASS six rows, signed results and markers',mean)
        gap='\u2014'
        check('+0.05',['+0.50','-0.70','+0.60',gap,gap,'-0.20'])
        expect(status).to_contain_text('4/6')
        expect(loc('#rows')).to_contain_text('294.65 K (calibration-unverified)')
        expect(loc('#rows')).to_contain_text('Missing')
        expect(loc('body')).to_contain_text('gray: no valid pair')
        marker=loc('ellipse[data-id=R1]')
        before=marker.get_attribute('cx')
        loc('#angle').press('ArrowRight')
        assert marker.get_attribute('cx')!=before
        page.screenshot(path='../Telemetry25.png',full_page=True)
        print('PASS keyboard rotation, legend, raw K and missing')
        a.select_option('B')
        expect(status).to_contain_text('different')
        assert not loc('#rack ellipse,#rows tr').count()
        b.select_option('A')
        check('-0.05',['-0.50','+0.70','-0.60',gap,gap,'+0.20'])
        a.select_option('A')
        b.select_option('C')
        check('-0.30',['-1.40','-1.60','+0.80','+0.60','+0.10','-0.30'])
        expect(status).to_contain_text('6/6')
        page.evaluate('()=>{window.hold=true;window.ready=new Promise(r=>window.notify=r)}')
        b.select_option('B')
        page.evaluate('()=>window.ready')
        b.select_option('C')
        expect(status).to_contain_text('-0.30')
        assert page.evaluate('release();old.aborted')
        expect(status).to_contain_text('-0.30')
        print('PASS stale response cancelled and equal runs cleared')
        page.goto(url+'index.html')
        def empty():
            expect(status).to_contain_text('sign-in')
            assert not loc('#rack ellipse,#rows tr').count()
            assert not loc('#window').text_content()
        def session(ms):
            page.evaluate("ms=>dispatchEvent(new CustomEvent('cortex:session',{detail:ms?{expiresAtMs:Date.now()+ms}:null}))",ms)
        empty()
        for expiry in [True,False]:
            session(60000)
            expect(status).to_contain_text('+0.05')
            if expiry: page.clock.fast_forward(61000)
            else: session(0)
            empty()
        print('PASS hosted gate, expiry and logout')
        for code in [401,503,200]:
            fault=None
            session(60000)
            expect(status).to_contain_text('+0.05')
            fault=code
            loc('#reload').click()
            expect(status).to_contain_text('sign-in' if code==401 else 'unavailable')
            assert not loc('#rack ellipse,#rows tr').count()
            print('PASS empty HTTP',code,'no fallback')
        assert not errors,errors
        print('PASS no external attempts or page errors')
        browser.close()
finally:
    server.terminate()
    server.wait()
