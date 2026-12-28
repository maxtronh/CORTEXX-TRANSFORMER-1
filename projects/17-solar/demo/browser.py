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
        status=loc('#status')
        picker=loc('#window')
        faces=loc('#plot polygon')
        def cleared():
            assert not loc('#plot > *,#rows tr,#head tr').count()
        def grid(n):
            expect(faces).to_have_count(n)
            assert loc('#plot text').all_text_contents()==loc('#rows td:first-child').all_text_contents()
            assert loc('#rows tr').count()==4
        expect(status).to_contain_text('4/5')
        expect(status).to_contain_text('2025-03-02, 2025-03-03, 2025-03-05, 2025-03-06')
        grid(21)
        assert loc('#rows td:last-child').all_text_contents()==['5.400000','5.400000','5.375000','4.850000']
        assert loc('#rows tr').nth(2).locator('td').nth(3).text_content()=='\u2014'
        print('PASS dry 21 polygons, labels, tie, missing day and four dates')
        before=faces.first.get_attribute('points')
        loc('#angle').press('ArrowRight')
        assert faces.first.get_attribute('points')!=before
        page.screenshot(path='../Solar32.png',full_page=True)
        print('PASS keyboard rotation')
        picker.select_option('cloudy')
        expect(status).to_contain_text('2025-08-04, 2025-08-05')
        expect(status).to_contain_text('withheld')
        grid(5)
        assert loc('polygon[fill="#a1a5b1"]').count()==4
        assert loc('#rows td:last-child').all_text_contents()==['Withheld']*4
        assert loc('#rows td:nth-last-child(2)').all_text_contents()==['3.625000','3.320000','3.033333','2.975000']
        page.screenshot(path='../Solar32-cloudy.png',full_page=True)
        print('PASS cloudy 5 polygons, available means retained, comparable withheld')
        page.evaluate('()=>{window.hold=true;window.ready=new Promise(r=>window.notify=r)}')
        picker.select_option('dry')
        page.evaluate('()=>window.ready')
        cleared()
        picker.select_option('cloudy')
        expect(status).to_contain_text('2/5')
        assert page.evaluate('release();old.aborted')
        grid(5)
        print('PASS pending and stale cancellation')
        page.goto(url+'index.html')
        def session(version):
            page.evaluate("v=>dispatchEvent(new CustomEvent('cortex:session',{detail:v?{identityVersion:v,expiresAtMs:Date.now()+60000}:null}))",version)
        expect(status).to_contain_text('sign-in')
        page.evaluate("dispatchEvent(new CustomEvent('cortex:session',{detail:{expiresAtMs:Date.now()+60000}}))")
        cleared()
        session(1)
        expect(status).to_contain_text('4/5')
        picker.select_option('cloudy')
        expect(status).to_contain_text('2/5')
        session(1)
        expect(status).to_contain_text('2/5')
        session(2)
        expect(status).to_contain_text('4/5')
        print('PASS identity required, renewal retains, account resets')
        page.clock.fast_forward(61000)
        expect(status).to_contain_text('sign-in')
        cleared()
        session(3)
        expect(status).to_contain_text('4/5')
        session(None)
        cleared()
        print('PASS expiry and logout')
        for code in [401,503,200]:
            fault=None
            session(4)
            expect(status).to_contain_text('4/5')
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
