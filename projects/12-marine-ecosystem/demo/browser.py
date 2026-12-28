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
        status=loc('#coverage')
        month,metric,tile=loc('#month'),loc('#metric'),loc('#tile')
        faces=loc('#plot polygon')
        detail=loc('#detail')
        expect(status).to_contain_text('2025-03')
        for name,counts,paired,ch,temp in [('2025-03',[114,118,106],'19/24','0.503000','23.605263'),
                                            ('2025-09',[110,110,102],'16/24','0.982375','26.606250')]:
            month.select_option(name)
            expect(status).to_contain_text(name)
            for value in [paired,ch,temp]:
                expect(loc('#paired')).to_contain_text(value)
            assert loc('#tile option').count()==24
            for key,n,label in zip(['chlorophyll','sst','ratio'],counts,['Teal','Orange','Blue']):
                metric.select_option(key)
                expect(faces).to_have_count(n)
                expect(loc('#legend')).to_contain_text(label)
                assert loc('#plot polygon[fill="#847658"]').count()==6
                assert loc('#plot polygon[stroke="white"]').count()==1
            print('PASS',name,counts,'common footprint',paired,ch,temp)
        tile.select_option('2')
        expect(detail).to_contain_text('Chlorophyll Unavailable')
        expect(detail).to_contain_text('26.9')
        for k in ['10','17']:
            tile.select_option(k)
            expect(detail).to_contain_text('ratio Unavailable')
            expect(detail).to_contain_text('2/3')
        tile.select_option('25')
        for value in ['1.713','26.0','1.1811','1.45034']:
            expect(detail).to_contain_text(value)
        print('PASS separate masks, short baselines and tile 25')
        before=faces.first.get_attribute('points')
        loc('#angle').press('ArrowRight')
        assert faces.first.get_attribute('points')!=before
        page.screenshot(path='../Marine27.png',full_page=True)
        print('PASS keyboard camera and legends')
        page.evaluate('()=>{window.hold=true;window.ready=new Promise(r=>window.notify=r)}')
        month.select_option('2025-03')
        page.evaluate('()=>window.ready')
        month.select_option('2025-09')
        expect(status).to_contain_text('2025-09')
        assert page.evaluate('release();old.aborted')
        expect(faces).to_have_count(102)
        print('PASS stale response aborted')
        page.goto(url+'index.html')
        def empty():
            expect(status).to_contain_text('sign-in')
            assert not faces.count() and not loc('#paired').text_content() and not detail.text_content()
            assert not loc('#detail').text_content()
        def session(ms):
            page.evaluate("ms=>dispatchEvent(new CustomEvent('cortex:session',{detail:ms?{expiresAtMs:Date.now()+ms}:null}))",ms)
        empty()
        for expiry in [True,False]:
            session(60000)
            expect(status).to_contain_text('2025-03')
            if expiry: page.clock.fast_forward(61000)
            else: session(0)
            empty()
        print('PASS hosted gate, expiry and logout')
        for code in [401,503,200]:
            fault=None
            session(60000)
            expect(status).to_contain_text('2025-03')
            fault=code
            loc('#reload').click()
            expect(status).to_contain_text('sign-in' if code==401 else 'unavailable')
            assert not faces.count() and not loc('#paired').text_content() and not detail.text_content()
            print('PASS empty HTTP',code,'no fallback')
        assert not errors,errors
        print('PASS no external attempts or page errors')
        browser.close()
finally:
    server.terminate()
    server.wait()
