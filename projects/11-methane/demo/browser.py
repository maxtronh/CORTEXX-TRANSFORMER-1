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
        scene=loc('#scene')
        layer=loc('#layer')
        pixel=loc('#pixel')
        faces=loc('#plot polygon')
        expect(status).to_contain_text('33/35')
        expect(status).to_contain_text('1871 ppb')
        expect(faces).to_have_count(159)
        assert loc('#groups td').all_text_contents()==['G1','6','57']
        assert loc('#plot polygon[fill="#ffd789"]').count()==6
        print('PASS contrast 159 faces and G1')
        for k,label in [('25','delta 22'),('7','delta 0'),('2','delta -1'),('9','QA masked')]:
            pixel.select_option(k)
            expect(loc('#detail')).to_contain_text(label)
        print('PASS inclusive threshold, zero, negative, masked')
        before=faces.first.get_attribute('points')
        loc('#angle').press('ArrowRight')
        assert faces.first.get_attribute('points')!=before
        expect(loc('#legend')).to_contain_text('Amber')
        page.screenshot(path='../Methane26.png',full_page=True)
        print('PASS camera and legend')
        scene.select_option('sparse')
        expect(status).to_contain_text('28/35')
        expect(status).to_contain_text('3/5')
        expect(loc('#groups')).to_contain_text('Not evaluated')
        expect(loc('#detail')).to_contain_text('Not evaluated')
        expect(faces).to_have_count(35)
        assert loc('#plot polygon[fill="#788198"]').count()==35
        print('PASS sparse withholding and 35 grey tops')
        layer.select_option('raw')
        expect(loc('#legend')).to_contain_text('Blue')
        assert loc('#plot polygon[fill="#85d1ed"]').count()==28
        assert loc('#plot polygon[fill="#788198"]').count()==7
        layer.select_option('delta')
        expect(faces).to_have_count(35)
        print('PASS raw retained and delta restored')
        page.evaluate('()=>{window.hold=true;window.ready=new Promise(r=>window.notify=r)}')
        scene.select_option('contrast')
        page.evaluate('()=>window.ready')
        scene.select_option('sparse')
        expect(status).to_contain_text('28/35')
        assert page.evaluate('release();old.aborted')
        expect(faces).to_have_count(35)
        print('PASS stale response aborted')
        page.goto(url+'index.html')
        def empty():
            expect(status).to_contain_text('sign-in')
            assert not loc('#plot polygon,#groups tr').count()
            assert not loc('#detail').text_content()
        def session(ms):
            page.evaluate("ms=>dispatchEvent(new CustomEvent('cortex:session',{detail:ms?{expiresAtMs:Date.now()+ms}:null}))",ms)
        empty()
        for expiry in [True,False]:
            session(60000)
            expect(status).to_contain_text('33/35')
            if expiry: page.clock.fast_forward(61000)
            else: session(0)
            empty()
        print('PASS hosted gate, expiry and logout')
        for code in [401,503,200]:
            fault=None
            session(60000)
            expect(status).to_contain_text('33/35')
            fault=code
            loc('#reload').click()
            expect(status).to_contain_text('sign-in' if code==401 else 'unavailable')
            assert not loc('#plot polygon,#groups tr').count()
            print('PASS empty HTTP',code,'no fallback')
        assert not errors,errors
        print('PASS no external attempts or page errors')
        browser.close()
finally:
    server.terminate()
    server.wait()
