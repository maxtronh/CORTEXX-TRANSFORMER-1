from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import subprocess
from collections import Counter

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
        choose=loc('#scenario')
        expect(status).to_contain_text('wet-demo')
        colors=dict(zip(['both','slope-only','rain-only','neither','unassessed'],
                        ['#fb9972','#e6c774','#71bee5','#7aaa92','#8a779a']))
        for name,counts in [('dry-demo',[0,34,0,11,4]),('wet-demo',[25,9,1,10,4]),('gapped-demo',[14,5,1,1,28])]:
            choose.select_option(name)
            expect(status).to_contain_text(name)
            rows=loc('#rows tr').evaluate_all('rs=>rs.map(r=>[r.dataset.cell,r.cells[1].textContent,r.cells[3].textContent])')
            faces=loc('#mesh polygon').evaluate_all('ps=>ps.map(p=>[p.dataset.cell,p.getAttribute("fill")])')
            assert len(rows)==49 and len(faces)==90
            assert Counter(r[2] for r in rows)==Counter(dict(zip(colors,counts)))
            assert Counter(map(tuple,faces))==Counter({(k,colors[d]):2 for k,s,d in rows if s!='Missing terrain'})
            print('PASS',name,counts,'49 rows and 90 matching faces')
        loc('#cell').select_option('5:1')
        expect(loc('#facts')).to_contain_text('Missing terrain')
        loc('#cell').select_option('0:0')
        expect(loc('#facts')).to_contain_text('Missing rainfall')
        for key in ['rotation','pitch']:
            poly=loc('#mesh polygon').first
            before=poly.get_attribute('points')
            loc('#'+key).press('ArrowRight')
            assert poly.get_attribute('points')!=before
        page.screenshot(path='../Landslide24.png',full_page=True)
        print('PASS missing reasons and keyboard camera')
        page.evaluate('()=>{window.hold=true;window.ready=new Promise(r=>window.notify=r)}')
        choose.select_option('dry-demo')
        page.evaluate('()=>window.ready')
        choose.select_option('wet-demo')
        expect(status).to_contain_text('wet-demo')
        assert page.evaluate('release();old.aborted')
        expect(status).to_contain_text('wet-demo')
        print('PASS stale response cancelled')
        page.goto(url+'index.html')
        def empty():
            expect(status).to_contain_text('sign-in')
            assert not loc('#mesh polygon,#rows tr,#facts dd').count()
        def session(ms):
            page.evaluate("ms=>dispatchEvent(new CustomEvent('cortex:session',{detail:ms?{expiresAtMs:Date.now()+ms}:null}))",ms)
        empty()
        for expiry in [True,False]:
            session(60000)
            expect(status).to_contain_text('wet-demo')
            if expiry: page.clock.fast_forward(61000)
            else: session(0)
            empty()
        print('PASS hosted gate, expiry and logout')
        for code in [401,503,200]:
            fault=None
            session(60000)
            expect(status).to_contain_text('wet-demo')
            fault=code
            loc('#reload').click()
            expect(status).to_contain_text('sign-in' if code==401 else 'unavailable')
            assert not loc('#mesh polygon,#rows tr,#facts dd').count()
            print('PASS empty HTTP',code,'no fallback')
        assert not errors,errors
        print('PASS no external attempts or page errors')
        browser.close()
finally:
    server.terminate()
    server.wait()
