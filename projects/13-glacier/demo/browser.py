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
        pair=loc('#pair')
        def verify(missing):
            expect(loc('#plot circle')).to_have_count(9)
            expect(loc('#rows tr')).to_have_count(9)
            assert loc('#plot circle[fill="none"]').evaluate_all('a=>a.map(e=>e.dataset.name).sort()')==missing
            assert loc('#plot polyline').count()==2
            for i,ids in enumerate([['C1','C2','C3','C4'],['I1','I2','I3','I4','I5']]):
                line=loc('#plot polyline').nth(i)
                assert line.get_attribute('stroke-dasharray')=='4 5'
                coords=[]
                for name in ids:
                    dot=loc(f'circle[data-name="{name}"]')
                    coords.append(dot.get_attribute('cx')+','+dot.get_attribute('cy'))
                assert line.get_attribute('points').split()==coords
        expect(status).to_contain_text('4 usable')
        verify(['I5'])
        assert loc('#rows td:nth-child(5)').all_text_contents()[4:8]==['-3.80','-2.20','-1.10','0.50']
        assert '-0.00' not in loc('#rows').inner_text()
        print('PASS adequate nine markers, rows, ordered dashed tracks and corrections')
        for key in ['angle','pitch']:
            before=loc('polyline').first.get_attribute('points')
            loc('#'+key).press('ArrowRight')
            assert loc('polyline').first.get_attribute('points')!=before
        print('PASS keyboard rotation and pitch')
        page.screenshot(path='../Glacier28.png',full_page=True)
        pair.select_option('sparse')
        expect(status).to_contain_text('2 usable')
        verify(['C2','C3','I4'])
        text=loc('#rows td:last-child').all_text_contents()
        assert text.count('missing later sample')==3 and text.count('insufficient offset controls')==4
        page.screenshot(path='../Glacier28-sparse.png',full_page=True)
        print('PASS sparse tracks and distinct missing reasons')
        page.evaluate('()=>{window.hold=true;window.ready=new Promise(r=>window.notify=r)}')
        pair.select_option('adequate')
        page.evaluate('()=>window.ready')
        pair.select_option('sparse')
        expect(status).to_contain_text('2 usable')
        assert page.evaluate('release();old.aborted')
        verify(['C2','C3','I4'])
        print('PASS stale response cancelled')
        page.goto(url+'index.html')
        def empty():
            expect(status).to_contain_text('sign-in')
            assert not loc('#plot > *,#rows tr').count()

        def session(ms):
            page.evaluate("ms=>dispatchEvent(new CustomEvent('cortex:session',{detail:ms?{expiresAtMs:Date.now()+ms}:null}))",ms)
        empty()
        for expiry in [True,False]:
            session(60000)
            expect(status).to_contain_text('4 usable')
            if expiry: page.clock.fast_forward(61000)
            else: session(0)
            empty()
        print('PASS hosted gate, expiry and logout')
        for code in [401,503,200]:
            fault=None
            session(60000)
            expect(status).to_contain_text('4 usable')
            fault=code
            loc('#reload').click()
            expect(status).to_contain_text('sign-in' if code==401 else 'unavailable')
            assert not loc('#plot > *,#rows tr').count()
            print('PASS empty HTTP',code,'no fallback')
        assert not errors,errors
        print('PASS no external attempts or page errors')
        browser.close()
finally:
    server.terminate()
    server.wait()
