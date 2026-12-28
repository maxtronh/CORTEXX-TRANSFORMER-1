"""Synthetic E2E of the product UI and admin, isolated loopback only."""
import os, socket, sys, threading, time
from unittest.mock import patch
import uvicorn
import app


def main():
    from playwright.sync_api import sync_playwright, expect
    os.environ['CORTEX_OWNER_EMAIL']='owner@example.invalid'
    os.environ['CORTEX_SESSION_SECRET']='test-only-long-product-session-secret-0001'
    os.environ['SUPABASE_PUBLISHABLE_KEY']='sb_publishable_test_only_000000000000'
    sock=socket.socket()
    sock.bind(('127.0.0.1',0))
    origin='http://127.0.0.1:'+str(sock.getsockname()[1])
    app.ORIGIN=origin
    server=uvicorn.Server(uvicorn.Config(app.app,log_level='error',access_log=False))
    thread=threading.Thread(target=server.run,kwargs={'sockets':[sock]},daemon=True)
    def synthetic_response(slug):
        item=app.archive(slug=slug)
        return {**item,'mode':'live','retrieved_at':'2026-12-26T00:00:00+00:00','observed_at':item['rows'][-1][0],'cache_hit':False}
    with patch.object(app,'identity',return_value='fixture-owner'),patch.object(app,'health',return_value={'status':200,'total':20,'complete':True}),patch.object(app,'live_module',side_effect=synthetic_response):
        thread.start()
        for _ in range(100):
            if server.started: break
            time.sleep(.1)
        assert server.started
        try:
            with sync_playwright() as pw:
                try:
                    b=pw.chromium.launch(channel='msedge' if sys.platform=='win32' else None,args=['--disable-background-networking'])
                except Exception:
                    b=pw.chromium.launch(args=['--disable-background-networking'])
                ctx=b.new_context(viewport={'width':1440,'height':900})
                page=ctx.new_page()
                page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(origin+'/') else r.abort())
                errors=[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                # No cookie means navigation redirects to login; do not authenticate an actual user.
                assert ctx.request.get(origin+'/api/admin/overview').status==401
                ctx.add_cookies([{'name':'cx_sid','value':app.mint_session_cookie('fixture-owner',{'Authorization':'Bearer test-only'},180),'url':origin,'httpOnly':True}])
                page.goto(origin+'/mission')
                expect(page.locator('nav button')).to_have_count(20)
                expect(page.locator('#title')).to_have_text('Agriculture Intelligence')
                expect(page.locator('#refreshSource')).to_be_visible()
                # Explicit on-demand mock response, not real provider.
                page.locator('#refreshSource').click()
                expect(page.locator('#status')).to_have_text('PROVIDER RESPONSE')
                expect(page.locator('#providerStatus')).to_contain_text('Provider response received')
                print('PASS authenticated product map UI and explicit source refresh')
                ids=page.locator('nav button').evaluate_all('(nodes)=>nodes.map(n=>n.dataset.slug)')
                for slug in ids:
                    page.locator('nav button[data-slug="'+slug+'"]').click()
                    expect(page.locator('nav button.active')).to_have_attribute('data-slug',slug)
                    expect(page.locator('#pipeline .step')).to_have_count(4)
                page.locator('nav button[data-slug="04-coastal"]').click()
                expect(page.locator('#status')).to_have_text('QUALITY HOLD')
                expect(page.locator('#results table')).to_have_count(0)
                page.locator('nav button[data-slug="01-wildfire"]').click()
                page.locator('#terrainBtn').click()
                expect(page.locator('#terrainView canvas')).to_be_visible()
                page.locator('#geoBtn').click()
                expect(page.locator('#map')).to_be_visible()
                print('PASS 20 user modules, coastal hold and verified DEM fallback')
                page.goto(origin+'/admin')
                expect(page.locator('#total')).to_have_text('20')
                expect(page.locator('#archive')).to_have_text('11')
                expect(page.locator('#quality_hold')).to_have_text('1')
                expect(page.locator('#unknown')).to_have_text('8')
                expect(page.locator('#module-list tr')).to_have_count(20)
                expect(page.locator('#check-list')).to_contain_text('Read verified')
                expect(page.locator('#module-list')).to_contain_text('Response received')
                page.locator('#filter').select_option('quality')
                expect(page.locator('#module-list tr')).to_have_count(1)
                page.locator('#filter').select_option('')
                page.set_viewport_size({'width':390,'height':844})
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                assert not errors,errors
                print('PASS admin inventory and observed provider event, mocked DB status, filter, 390px layout')
                r=ctx.request.post(origin+'/logout',headers={'origin':origin},max_redirects=0)
                assert r.status==303
                assert ctx.request.get(origin+'/api/admin/overview').status==401
                assert ctx.request.get(origin+'/api/archive').status==401
                print('PASS logout denies admin and source API')
                b.close()
        finally:
            server.should_exit=True
            thread.join(5)


if __name__ == '__main__':
    main()

