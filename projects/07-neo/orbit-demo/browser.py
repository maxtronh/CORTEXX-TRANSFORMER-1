from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import math
import subprocess

server = subprocess.Popen(['node', 'dev.mjs', '--test'], cwd=Path(__file__).parent,
                          stdout=subprocess.PIPE, text=True)
try:
    root = server.stdout.readline().strip()
    assert root.startswith('http://127.0.0.1:')
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel='msedge', args=['--disable-background-networking',
            '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
        page = browser.new_page(service_workers='block')
        page.set_default_timeout(4000)
        errors, calls = [], []
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        fault = None

        def intercept(route):
            url = route.request.url
            if not url.startswith(root + '/'):
                errors.append('external')
                return route.abort()
            if '/api/' in url:
                calls.append(url)
                if fault:
                    return route.fulfill(status=fault, content_type='application/json', body='')
            route.continue_()

        page.route('**/*', intercept)
        page.add_init_script("""const native=window.fetch;
          window.violations=0;
          document.addEventListener('securitypolicyviolation',()=>violations++);
          window.fetch=async (url,opts)=>{
            const res=await native(url,opts);
            if(window.hold && url.includes('orbit=')){
              window.hold=false;
              window.old=opts.signal;
              await new Promise(resolve=>{window.release=resolve;window.notify();});
            }
            return res;
          };""")
        page.clock.install()
        response = page.goto(root+'/p07/')
        assert "default-src 'none'" in response.headers['content-security-policy']
        first = page.locator('#facts td').first
        marker = page.locator('#plot circle').last
        status = page.locator('#status')
        choose = page.locator('#object')
        for name, a, e, i, node, peri in [('tilted',1.33,.29,33,52,36),
                ('eccentric',1.77,.58,17,137,78), ('coplanar',1.15,.18,0,0,26)]:
            choose.select_option(name)
            expect(first).to_have_text(name)
            assert page.locator('#plot circle').count() == (4 if i else 2)
            I, N, W, A, E = map(math.radians,[i,node,peri,-35,34])
            for key, angle in [('Home',0),('ArrowRight',1)]:
                page.locator('#anomaly').press(key)
                nu = math.radians(angle)
                r = a*(1-e**2)/(1+e*math.cos(nu))
                u = W+nu
                x = r*(math.cos(u)*math.cos(N+A)-math.sin(u)*math.cos(I)*math.sin(N+A))
                y = r*(math.cos(u)*math.sin(N+A)+math.sin(u)*math.cos(I)*math.cos(N+A))
                z = r*math.sin(u)*math.sin(I)
                assert abs(float(marker.get_attribute('cx'))-420-75*x)<1e-7
                assert abs(float(marker.get_attribute('cy'))-230+75*(y*math.sin(E)+z*math.cos(E)))<1e-7
                assert page.locator('#facts td').nth(5).inner_text()==f'{r:.2f} AU'
            print('PASS',name,'selection, coordinates at 0 and 1 degree, radius, node count')
        for control in ['azimuth','elevation']:
            before = marker.get_attribute('cy')
            page.locator('#'+control).press('ArrowRight')
            assert before != marker.get_attribute('cy')
        page.screenshot(path='../NEO22.png',full_page=True)
        print('PASS both keyboard camera controls')
        page.evaluate('()=>{window.ready=new Promise(r=>window.notify=r);window.hold=true;}')
        choose.select_option('tilted')
        page.evaluate("()=>window.ready")
        choose.select_option('eccentric')
        expect(first).to_have_text('eccentric')
        assert page.evaluate('release();old.aborted')
        expect(first).to_have_text('eccentric')
        assert page.evaluate('violations')==0
        print('PASS stale request aborted and late response ignored')
        calls.clear()
        page.goto(root+'/p07/index.html')
        expect(status).to_contain_text('sign-in')
        assert not calls

        def session(duration):
            page.evaluate("""ms=>dispatchEvent(new CustomEvent('cortex:session',
                {detail:ms?{expiresAtMs:Date.now()+ms}:null}))""",duration)

        def cleared():
            assert page.locator('#plot > *, #facts tr').count()==0

        session(60000)
        expect(first).to_have_text('tilted')
        choose.select_option('coplanar')
        expect(first).to_have_text('coplanar')
        session(60000)
        expect(first).to_have_text('coplanar')
        page.clock.fast_forward(61000)
        expect(status).to_contain_text('sign-in')
        cleared()
        session(60000)
        expect(first).to_have_text('tilted')
        page.evaluate('()=>{window.ready=new Promise(r=>window.notify=r);window.hold=true;}')
        choose.select_option('eccentric')
        page.evaluate("()=>window.ready")
        session(0)
        assert page.evaluate('release();old.aborted')
        cleared()
        print('PASS hosted startup, renewal, timed expiry, logout in flight')
        for code in [401,503,404,200]:
            fault = None
            session(60000)
            expect(first).to_have_text('tilted')
            calls.clear()
            fault = code
            page.locator('#reload').click()
            expect(status).to_contain_text('sign-in' if code==401 else 'unavailable')
            cleared()
            assert len(calls)==1
            print('PASS empty HTTP',code,'cleared without retry or fallback')
        assert not errors and page.evaluate('violations')==0
        print('PASS no external attempts, CSP violations or script errors')
        browser.close()
finally:
    server.terminate()
    server.wait(timeout=10)
