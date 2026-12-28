from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import subprocess

server = subprocess.Popen(['node','dev.mjs','--test'],cwd=Path(__file__).parent,stdout=subprocess.PIPE,text=True)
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
        net=loc('#change dd').first
        notice=loc('#notice')
        a,b,c=['2025-0'+i+'-10' for i in '678']
        def check(value,g,l,u):
            expect(net).to_contain_text(value)
            expect(loc('#grid polygon')).to_have_count(57)
            expect(loc('#scenes tr')).to_have_count(2)
            for color,count in zip(['#76eac3','#ffae79','#776f91'],[g,l,u]):
                assert loc('#grid polygon[fill="'+color+'"]').count()==count
            print('PASS net',value,'gain/loss/excluded',g,l,u)
        check('0.00',2,2,5)
        expect(loc('#scenes')).to_contain_text('51 / 56')
        expect(loc('#scenes')).to_contain_text('0.12 km\xb2 to 0.17')
        page.screenshot(path='../Water23.png',full_page=True)
        for key in ['turn','pitch']:
            poly=loc('#grid polygon').first
            before=poly.get_attribute('points')
            loc('#'+key).press('ArrowRight')
            assert poly.get_attribute('points')!=before
        loc('#layer').select_option('later')
        assert loc('#grid polygon[fill="#62c5f3"]').count()==12
        loc('#layer').select_option('change')
        print('PASS keyboard and August layer')
        loc('#later').select_option(b)
        check('+0.05',5,0,0)
        loc('#earlier').select_option(b)
        expect(notice).to_contain_text('increasing')
        assert not loc('#grid polygon,#scenes tr').count()
        loc('#later').select_option(c)
        check('-0.04',0,4,5)
        page.evaluate('()=>{window.hold=true;window.ready=new Promise(r=>window.notify=r)}')
        loc('#earlier').select_option(a)
        page.evaluate('()=>window.ready')
        loc('#later').select_option(b)
        expect(net).to_contain_text('+0.05')
        assert page.evaluate('release();old.aborted')
        expect(net).to_contain_text('+0.05')
        print('PASS invalid pair clears and late response aborted')
        page.goto(url+'index.html')
        def empty():
            expect(notice).to_contain_text('sign-in')
            assert not loc('#grid polygon,#scenes tr,#change dd').count()
        def session(ms):
            page.evaluate("ms=>dispatchEvent(new CustomEvent('cortex:session',{detail:ms?{expiresAtMs:Date.now()+ms}:null}))",ms)
        empty()
        for expiry in [True,False]:
            session(60000)
            expect(net).to_contain_text('0.00')
            if expiry: page.clock.fast_forward(61000)
            else: session(0)
            empty()
        print('PASS hosted gate, expiry and logout')
        for code in [401,503,200]:
            fault=None
            session(60000)
            expect(net).to_contain_text('0.00')
            fault=code
            loc('#reload').click()
            expect(notice).to_contain_text('sign-in' if code==401 else 'unavailable')
            assert not loc('#grid polygon,#scenes tr,#change dd').count()
            print('PASS empty HTTP',code,'no fallback')
        assert not errors,errors
        print('PASS no external requests or page errors')
        browser.close()
finally:
    server.terminate()
    server.wait()
