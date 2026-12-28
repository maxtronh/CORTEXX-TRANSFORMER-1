"""End-to-end Edge verification against 8045, 8044, and isolated stateless test server."""
import socket
import threading
import time
import uvicorn
from playwright.sync_api import expect, sync_playwright

import app as a
from shell_bridge import slugs

prod = a.ORIGIN
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='msedge', args=['--disable-background-networking'])
    p = browser.new_page()
    p.set_default_timeout(30000)
    p.goto(prod, timeout=45000)
    print('Edge', p.locator('[role=status]').inner_text())
    for path in [
        '/api/status', '/api/archive', '/api/archive/08-water', '/api/archive/20-urban-growth',
        '/api/live/04-coastal', '/api/terrain-grid', '/api/firms', '/api/power', '/api/gibs',
        '/viewer3d.js', '/platform/projects', '/platform/projects/08-water',
        '/platform/projects/09-landslide', '/platform/projects/13-glacier',
        '/platform/projects/16-ocean', '/platform/projects/20-urban-growth', '/terrain',
    ]:
        r = p.request.get(prod + path)
        assert r.status == 401 or (path == '/api/live/04-coastal' and r.status == 404), (path, r.status)
    assert p.request.post(prod + '/api/firms', headers={'Origin': 'http://wrong.invalid'}).status == 403
    print('PASS unsigned access denied on live 8045 and cross-origin POST rejected')
    assert p.request.get('http://127.0.0.1:8044/platform/projects').ok
    print('PASS original 8044 synthetic preview still reachable')

    sock = socket.socket()
    sock.bind(('127.0.0.1', 0))
    origin = 'http://127.0.0.1:' + str(sock.getsockname()[1])
    a.ORIGIN = origin
    a.google = lambda: False
    obs_ids = {2, 3, 4, 5, 6, 9, 15, 17}
    a.health = lambda *args: {
        'auth': 'Test only', 'database': 'Metadata table readable under test double', 'status': 200, 'checked': 'offline',
        'total': 20, 'counts': {'observed': 8, 'fixture': 0, 'unknown': 12},
        'rows': [
            {
                'project_id': i,
                'source': 'NOAA_COOPS' if i == 4 else 'NASA_POWER' if i in obs_ids else 'unknown',
                'provenance': 'observed' if i in obs_ids else 'unknown',
                'observed_at': '2024-07-20T00:00:00+00:00' if i in obs_ids else None,
                'retrieved_at': '2026-12-24T05:16:37+00:00' if i in obs_ids else None,
                'fresh_until': None,
                'freshness': 'unknown',
            }
            for i in range(1, 21)
        ],
    }
    a.fires = lambda *_: (_ for _ in ()).throw(AssertionError())

    orig_live = a.live_module
    def fake_live(slug):
        item = a.archive(slug=slug)
        item['mode'] = 'live'
        item['cache_hit'] = False
        item['provider_cadence'] = 'Test live cadence'
        item['observed_at'] = item['rows'][-1][0]
        item['fresh_until'] = '2026-12-25T00:00:00+00:00'
        return item
    a.live_module = fake_live

    server = uvicorn.Server(uvicorn.Config(a.app, log_level='error', access_log=False))
    threading.Thread(target=server.run, kwargs={'sockets': [sock]}, daemon=True).start()
    while not server.started:
        time.sleep(0.1)

    sid = a.mint_session_cookie('test', {}, 180)
    ctx = browser.new_context(viewport={'width': 1280, 'height': 800})
    ctx.add_cookies([{'name': 'cx_sid', 'value': sid, 'url': origin, 'httpOnly': True}])
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)[:140]))
    page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin + '/') and '/api/firms' not in r.request.url else r.abort())

    # 1. Hub /workspace
    page.goto(origin + '/workspace')
    expect(page.locator('nav li a')).to_have_count(20)
    expect(page.locator('#days tr')).to_have_count(8, timeout=35000)
    expect(page.locator('#image')).to_be_visible(timeout=35000)
    assert page.locator('#image').evaluate('img=>img.naturalWidth===512&&img.naturalHeight===384')
    expect(page.locator('#terrain-viewer canvas')).to_be_visible()
    expect(page.locator('#terrain-viewer')).to_contain_text('TRUE ELEVATION')
    expect(page.locator('#agriculture-locator')).to_contain_text('FLAT WGS84 DATUM')
    expect(page.locator('#flood-rows tr')).to_have_count(8)
    expect(page.locator('#coastal-rows tr')).to_have_count(4)
    expect(page.locator('#urban-heat-rows tr')).to_have_count(4)
    expect(page.locator('#air-quality-rows tr')).to_have_count(4)
    expect(page.locator('#water-rows tr')).to_have_count(4)
    expect(page.locator('#water-ctx')).to_contain_text('GWETTOP')
    expect(page.locator('#landslide-rows tr')).to_have_count(6)
    expect(page.locator('#landslide-caveat')).to_contain_text('NOT landslide susceptibility')
    expect(page.locator('#glacier-rows tr')).to_have_count(8)
    expect(page.locator('#glacier-rows')).to_contain_text('MOD10A1')
    expect(page.locator('#dust-rows tr')).to_have_count(4)
    expect(page.locator('#ocean-rows tr')).to_have_count(13)
    expect(page.locator('#ocean-ctx')).to_contain_text('Monterey station 9413450')
    expect(page.locator('#solar-rows tr')).to_have_count(4)
    expect(page.locator('#urban-growth-rows tr')).to_have_count(3)
    expect(page.locator('#urban-growth-ctx')).to_contain_text('MCD12Q1')
    expect(page.locator('#catalog-table tr')).to_have_count(21)
    expect(page.locator('#catalog-status')).to_contain_text('8 observed, 12 unknown')
    page.locator('#coastal .live-btn').click()
    expect(page.locator('#coastal-status')).to_contain_text('LIVE online fetch')
    expect(page.locator('#coastal-meta')).to_contain_text('Test live cadence')
    assert not errors, errors
    print('PASS hub workspace: live POWER+GIBS, P01 true DEM, on-demand live button, 20-module catalog')

    # Mobile responsive check
    page.set_viewport_size({'width': 390, 'height': 844})
    page.wait_for_timeout(150)
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')
    expect(page.locator('#terrain-viewer canvas')).to_be_visible()
    expect(page.locator('#ocean-chart')).to_be_visible()
    page.set_viewport_size({'width': 1280, 'height': 800})
    print('PASS responsive mobile 390px layout without horizontal overflow')

    # 2. Checksum-pinned standalone 3D terrain sandbox
    page.goto(origin + '/terrain')
    expect(page.locator('canvas').first).to_be_visible()
    page.wait_for_timeout(600)
    page.get_by_role('button', name='Perspective').click()
    expect(page.locator('body')).to_contain_text('Perspective ·')
    assert not errors, errors
    print('PASS checksum-pinned standalone terrain opens in sandbox')

    # 3. Protected P01 & P02
    page.goto(origin + '/platform/projects/01-wildfire')
    expect(page.locator('#firms')).to_be_enabled()
    expect(page.locator('#terrain-viewer canvas')).to_be_visible()
    page.locator('#terrain-viewer').get_by_role('button', name='Perspective').click()
    expect(page.locator('#terrain-viewer')).to_contain_text('Perspective · True DEM')
    box = page.locator('#terrain-viewer canvas').bounding_box()
    page.mouse.click(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
    expect(page.locator('#terrain-viewer')).to_contain_text('EGM2008')
    expect(page.locator('#wildfire-locator')).to_contain_text('FLAT WGS84 DATUM')
    assert page.locator('#days,#image,#firms-rows').count() == 0
    expect(page.locator('#fire')).to_have_text('No request sent.')
    print('PASS protected P01 embedded 3D DEM interaction, flat India locator, and FIRMS opt-in')

    page.goto(origin + '/platform/projects/02-agriculture')
    expect(page.locator('#days tr')).to_have_count(8, timeout=35000)
    expect(page.locator('#image')).to_be_visible(timeout=35000)
    assert page.locator('#image').evaluate('img=>img.naturalWidth===512&&img.naturalHeight===384')
    expect(page.locator('#agriculture-locator canvas')).to_be_visible()
    expect(page.locator('#agriculture-locator')).to_contain_text('FLAT WGS84 DATUM')
    expect(page.locator('#agriculture-meta')).to_be_visible()
    assert page.locator('#firms,#rows,#flood-rows').count() == 0
    print('PASS protected P02 live POWER, live GIBS, and flat WGS84 3D locator')

    # 4. Protected P03-P06, P08-P09, P13, P15-P17, P20 canonical routes
    for slug, section, rows_sel, row_cnt, unit_txt in [
        ('03-flood', '#flood', '#flood-rows tr', 8, 'mm/day'),
        ('04-coastal', '#coastal', '#coastal-rows tr', 4, 'm MLLW'),
        ('05-urban-heat', '#urban-heat', '#urban-heat-rows tr', 4, '°C'),
        ('06-air-quality', '#air-quality', '#air-quality-rows tr', 4, 'dimensionless'),
        ('08-water', '#water', '#water-rows tr', 4, '% browse px'),
        ('09-landslide', '#landslide', '#landslide-rows tr', 6, 'mm/day'),
        ('13-glacier', '#glacier', '#glacier-rows tr', 8, 'MOD10A1'),
        ('15-dust', '#dust', '#dust-rows tr', 4, 'Jaisalmer'),
        ('16-ocean', '#ocean', '#ocean-rows tr', 13, 'm rel. MSL'),
        ('17-solar', '#solar', '#solar-rows tr', 4, 'kWh/m²/day'),
        ('20-urban-growth', '#urban-growth', '#urban-growth-rows tr', 3, '% overview px'),
    ]:
        page.goto(origin + '/platform/projects/' + slug)
        expect(page.locator('nav [aria-current]')).to_have_count(1)
        expect(page.locator(section)).to_be_visible()
        expect(page.locator(section + ' .geo3d-box canvas')).to_be_visible()
        expect(page.locator(section + ' .geo3d-box')).to_contain_text('FLAT WGS84 DATUM')
        expect(page.locator(section + ' svg.chart-svg')).to_be_visible()
        expect(page.locator(rows_sel)).to_have_count(row_cnt)
        expect(page.locator(section)).to_contain_text('LIVE online fetch')
        expect(page.locator(section)).to_contain_text(unit_txt)
        assert page.locator('#firms,#days,#rows').count() == 0
    page.goto(origin + '/workspace?project=08-water')
    expect(page.locator('#water-rows tr')).to_have_count(4)
    print('PASS protected P03-P06, P08-P09, P13, P15-P17, P20 live routes and /workspace?project compatibility')

    # 5. Remaining unknown/synthetic routes (P07 NEO, P10-P12, P14, P18-P19)
    for slug in [s for s in slugs if s not in a.SOURCE_SLUGS]:
        page.goto(origin + '/platform/projects/' + slug)
        expect(page.locator('nav [aria-current]')).to_have_count(1)
        expect(page.locator('#workspace > header')).to_contain_text('UNKNOWN')
        expect(page.locator('#workspace main svg').first).to_be_visible()
    assert not errors, errors
    print('PASS remaining P07, P10-P12, P14, P18-P19 routes render with UNKNOWN status and zero errors')

    a.revoke_cookie('sid', sid)
    assert ctx.request.get(origin + '/api/power').status == 401
    assert ctx.request.get(origin + '/api/archive').status == 401
    assert ctx.request.get(origin + '/api/live/04-coastal').status == 401
    assert ctx.request.get(origin + '/api/terrain-grid').status == 401
    assert not errors, errors
    print('PASS revoked stateless session denied')
    a.live_module = orig_live
    server.should_exit = True
    browser.close()
