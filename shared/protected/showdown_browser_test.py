"""Reproducible versioned Playwright browser QA for all 20 modules, DEM, /mission, /admin, and durable state."""
from __future__ import annotations

import argparse
import hashlib
import os
from pathlib import Path
import socket
import struct
import sys
import tempfile
import threading
import time
from unittest.mock import patch
import zlib

import uvicorn
from playwright.sync_api import expect, sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from durable_state_test import STATE_TOKEN, _start_pg_bridge, _stop_proc  # noqa: E402


def _make_png(w: int, h: int, val: int = 33) -> bytes:
    row = b'\x00' + bytes([val]) * w
    raw = zlib.compress(row * h)
    ihdr = struct.pack('>IIBBBBB', w, h, 8, 0, 0, 0, 0)

    def chunk(tag: bytes, payload: bytes) -> bytes:
        return struct.pack('>I4s', len(payload), tag) + payload + struct.pack('>I', zlib.crc32(tag + payload) & 0xFFFFFFFF)

    return bytes.fromhex('89504e470d0a1a0a') + chunk(b'IHDR', ihdr) + chunk(b'IDAT', raw) + chunk(b'IEND', b'')


def _launch_browser(pw):
    if sys.platform == 'win32':
        try:
            return pw.chromium.launch(channel='msedge', args=['--disable-background-networking'])
        except Exception:
            pass
    return pw.chromium.launch(args=['--disable-background-networking'])


def main(artifacts_dir: Path | None = None) -> None:
    sock = socket.socket()
    sock.bind(('127.0.0.1', 0))
    port = sock.getsockname()[1]
    origin = f'http://127.0.0.1:{port}'

    tmp_dir = Path(tempfile.mkdtemp(prefix='cortex-browser-pg-'))
    pg_proc = None
    server = None
    th = None
    os.environ['VERCEL'] = '1'
    os.environ['VERCEL_URL'] = f'127.0.0.1:{port}'
    os.environ['CORTEX_OWNER_EMAIL'] = 'owner@example.invalid'
    os.environ['SUPABASE_PUBLISHABLE_KEY'] = 'sb_publishable_test_only_000000000000'
    os.environ['CORTEX_SESSION_SECRET'] = 'showdown-test-session-secret-32-chars-minimum-01'
    os.environ.pop('CORTEX_STATE_URL', None)
    os.environ.pop('CORTEX_STATE_TOKEN', None)

    import app as a  # noqa: E402
    import bundle_manifest  # noqa: E402
    import durable_state  # noqa: E402
    import httpx as _httpx  # noqa: E402
    import main as root_main  # noqa: E402
    from shell_bridge import slugs  # noqa: E402

    assert root_main.app is a.app

    try:
        pg_proc, pg_http_url = _start_pg_bridge(tmp_dir / 'pgdata')
        real_post = _httpx.post

        def _https_to_local_pg(url, *args, **kwargs):
            s = str(url)
            if s.startswith('https://state.cortex-test.invalid/rpc/'):
                return real_post(pg_http_url + '/rpc/' + s.split('/rpc/', 1)[1], *args, **kwargs)
            return real_post(url, *args, **kwargs)

        expected_ui = (ROOT / 'shared/protected/ui.js').read_bytes()
        expected_ui_sha = hashlib.sha256(expected_ui).hexdigest()
        b_stat = bundle_manifest.verify_bundle(ROOT, check_ignores=True, check_syntax=True)
        assert b_stat['ok'] is True and b_stat['ui_js_sha256'] == expected_ui_sha

        fake_gibs = _make_png(512, 384, 55)
        a.ORIGIN = origin
        a.google = lambda: True
        a.health = lambda *args, **kwargs: {
            'auth': 'Test only',
            'database': 'Mocked RLS',
            'status': 200,
            'checked': '2026-12-28T00:00:00+00:00',
            'total': 20,
            'complete': True,
            'missing_project_ids': [],
            'counts': {'observed': 12, 'fixture': 0, 'unknown': 8},
            'rows': [
                {
                    'project_id': i,
                    'source': 'NOAA_COOPS' if i in (4, 16) else 'ESA_WorldCover' if i == 20 else 'NASA_POWER' if i in (2, 3, 5, 6, 8, 9, 13, 15, 17) else 'unknown',
                    'provenance': 'observed' if i in (2, 3, 4, 5, 6, 8, 9, 13, 15, 16, 17, 20) else 'unknown',
                    'observed_at': '2024-07-20T00:00:00+00:00' if i in (2, 3, 4, 5, 6, 8, 9, 13, 15, 16, 17, 20) else None,
                    'retrieved_at': '2026-12-24T05:16:37+00:00' if i in (2, 3, 4, 5, 6, 8, 9, 13, 15, 16, 17, 20) else None,
                    'fresh_until': None,
                    'freshness': 'unknown',
                }
                for i in range(1, 21)
            ],
        }
        a.weather = lambda: {
            'mode': 'archive_fallback',
            'cache_hit': False,
            'provider_cadence': 'MERRA-2',
            'observed_at': '2024-07-21T00:00:00+00:00',
            'retrieved': '2026-12-24T04:50:32+00:00',
            'fresh_until': None,
            'fallback_reason': 'MockOffline',
            'temperature_context': {
                'observed_at': '2024-08-07 12:00',
                'value_c': 26.76,
                'provider': 'NASA POWER',
                'note': 'Nagpur archive T2M recorded separately on 2024-08-07 12:00 UTC',
            },
            'rows': [[f'2024-07-{15+d:02d}', None, float(d)] for d in range(7)],
        }
        a.imagery_live = lambda: (
            fake_gibs,
            {'retrieved': '2026-12-28T00:00:00+00:00', 'observed_date': '2026-12-27', 'mode': 'live', 'provider_cadence': 'VIIRS NOAA-20', 'cache_hit': False},
        )
        a.live_module = lambda slug: {
            **a.archive(slug=slug),
            'mode': 'live',
            'cache_hit': False,
            'provider_cadence': 'Mocked live cadence',
            'observed_at': a.archive(slug=slug)['rows'][-1][0],
            'fresh_until': '2026-12-29T00:00:00+00:00',
        }
        a.identity = lambda *_args: 'showdown-owner'
        a.fires = lambda *_args: {
            'source': 'VIIRS_NOAA20_NRT',
            'cache_hit': False,
            'provider_cadence': 'NRT 24h',
            'observed_at': '2026-12-28T01:00:00+00:00',
            'retrieved': '2026-12-28T02:00:00+00:00',
            'fresh_until': '2026-12-28T02:15:00+00:00',
            'rows': [['2026-12-28 01:00', 78.9, 21.1]],
        }

        server = uvicorn.Server(uvicorn.Config(a.app, log_level='error', access_log=False))
        th = threading.Thread(target=server.run, kwargs={'sockets': [sock]}, daemon=True)
        th.start()
        while not server.started:
            time.sleep(0.05)

        with sync_playwright() as pw, patch.object(durable_state.httpx, 'post', side_effect=_https_to_local_pg):
            browser = _launch_browser(pw)
            try:
                # 0. Hosted mode WITHOUT durable state fails closed cleanly (503 + auth_ready: false)
                anon = browser.new_context()
                hz_unconf = anon.request.get(origin + '/api/healthz').json()
                assert hz_unconf['auth_ready'] is False and 'CORTEX_STATE_URL' in hz_unconf['missing_env']
                assert anon.request.get(origin + '/workspace').status == 503

                # Enable real durable PGlite store over validated HTTPS adapter URL
                os.environ['CORTEX_STATE_URL'] = 'https://state.cortex-test.invalid'
                os.environ['CORTEX_STATE_TOKEN'] = STATE_TOKEN

                # 1. Unauthenticated / security gates
                for p in ('/workspace', '/mission', '/admin', '/api/admin/overview', '/api/archive', '/platform/projects/07-neo'):
                    assert anon.request.get(origin + p).status == 401, p
                assert anon.request.get(origin + '/api/healthz', headers={'host': 'cortex-evil.vercel.app'}).status == 400
                hz = anon.request.get(origin + '/api/healthz').json()
                assert hz['ok'] is True and hz['bundle_verified'] is True and hz['durable_state_ready'] is True and hz['ui_js_sha256'] == expected_ui_sha
                pg_blk = anon.new_page()
                pg_blk.goto(origin + '/?blocked')
                expect(pg_blk.locator('[role=status]')).to_contain_text('Sign-in blocked')
                anon.close()

                # 2. Authenticated desktop & mobile E2E under VERCEL=1 + real PGlite Postgres
                ctx = browser.new_context(viewport={'width': 1280, 'height': 800})
                sid = a.mint_session_cookie('showdown-owner', {'Authorization': 'Bearer mock-token'}, 300)
                ctx.add_cookies([{'name': 'cx_sid', 'value': sid, 'url': origin, 'httpOnly': True}])
                page = ctx.new_page()
                page.set_default_timeout(20000)

                page_errors: list[str] = []
                bad_reqs: list[tuple[int, str]] = []
                same_origin_failed: list[tuple[str, str | None]] = []
                external_blocked: list[str] = []
                page.on('pageerror', lambda e: page_errors.append(str(e)))
                page.on('requestfailed', lambda req: same_origin_failed.append((req.url, req.failure)) if req.url.startswith(origin + '/') and req.failure != 'net::ERR_ABORTED' else None)

                def on_console(m):
                    if m.type != 'error':
                        return
                    loc_url = (m.location or {}).get('url', '')
                    if any(x in loc_url for x in ('/favicon.ico', '/api/firms', '/api/live/', '/api/admin/overview')):
                        return
                    if m.text == 'Failed to load resource: net::ERR_FAILED' and external_blocked and not loc_url.startswith(origin + '/'):
                        return
                    page_errors.append(f'console.{m.type}[{loc_url}]: {m.text}')

                page.on('console', on_console)
                page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin + '/') else (external_blocked.append(r.request.url), r.abort())[1])
                page.on('response', lambda r: bad_reqs.append((r.status, r.url)) if r.status >= 400 and not r.url.endswith('/favicon.ico') and r.status != 429 else None)

                # Verify HTTP POST downgraded from hosted HTTPS returns 403 fail-closed
                assert ctx.request.post(origin + '/api/firms', headers={'origin': origin}).status == 403
                assert ctx.request.post(origin + '/logout', headers={'origin': origin}).status == 403

                # Verify ALL 20 modules (/platform/projects/<slug>) and hosted preview under VERCEL=1 without Node
                page.goto(origin + '/platform/preview/03-flood')
                expect(page.locator('html')).to_have_attribute('data-shell', 'offline')

                for s in slugs:
                    page.goto(origin + '/platform/projects/' + s)
                    expect(page.locator('nav [aria-current]')).to_have_count(1)
                    assert 'Synthetic preview asset omitted' not in page.locator('body').inner_text(), s

                # Verify synthetic modules' interactive detail selectors under VERCEL=1 without Node
                page.goto(origin + '/platform/projects/07-neo')
                expect(page.locator('#object option')).to_have_count(3)
                page.locator('#object').select_option('eccentric')
                expect(page.locator('#facts')).to_contain_text('eccentric')

                page.goto(origin + '/platform/projects/10-space-life-science')
                expect(page.locator('#summary')).to_contain_text('Synthetic A to B', timeout=10000)
                page.locator('#b').select_option('C')
                expect(page.locator('#summary')).to_contain_text('Synthetic A to C')

                page.goto(origin + '/platform/projects/11-methane')
                expect(page.locator('#scene option')).to_have_count(2)
                page.locator('#scene').select_option('sparse')
                expect(page.locator('#summary')).to_contain_text('sparse')

                page.goto(origin + '/platform/projects/12-marine-ecosystem')
                page.locator('#month').select_option('2025-09')
                expect(page.locator('#coverage')).to_contain_text('2025-09')

                page.goto(origin + '/platform/projects/14-coral-reef')
                page.locator('#window').select_option('2025-07-14')
                expect(page.locator('#summary')).to_contain_text('2025-07-14')

                page.goto(origin + '/platform/projects/18-subsidence')
                page.locator('#track').select_option('descending')
                expect(page.locator('#status')).to_contain_text('descending')

                page.goto(origin + '/platform/projects/19-forest-carbon')
                page.locator('#stratum').select_option('west')
                expect(page.locator('#summary')).to_contain_text('west')

                # Verify full ui.js bytes & /workspace
                ui_res = ctx.request.get(origin + '/ui.js')
                assert ui_res.status == 200 and len(ui_res.body()) == len(expected_ui) and hashlib.sha256(ui_res.body()).hexdigest() == expected_ui_sha
                page.goto(origin + '/workspace')
                expect(page.locator('#power')).to_contain_text('2024-08-07 12:00 UTC')
                expect(page.locator('#days tr')).to_have_count(8)
                expect(page.locator('#coastal-status')).to_contain_text('QUALITY HOLD')
                expect(page.locator('#coastal-meta a')).to_be_visible()
                expect(page.locator('#terrain-viewer canvas')).to_be_visible()
                expect(page.locator('#catalog-table tr')).to_have_count(21)
                if artifacts_dir:
                    page.screenshot(path=str(artifacts_dir / 'showdown_workspace.png'), full_page=False)

                # Local durable mode (POST /api/firms and /logout over HTTP loopback, still strictly Postgres-backed)
                os.environ.pop('VERCEL', None)
                os.environ['CORTEX_REQUIRE_DURABLE_STATE'] = '1'
                os.environ['CORTEX_STATE_URL'] = pg_http_url

                page.goto(origin + '/platform/projects/01-wildfire')
                firms_intercept = {'hit': False}

                def firms_handler(route):
                    if not firms_intercept['hit']:
                        firms_intercept['hit'] = True
                        route.fulfill(status=429, headers={'Retry-After': '30'}, body='limited')
                    else:
                        route.continue_()

                page.route('**/api/firms', firms_handler)
                page.locator('#firms').click()
                expect(page.locator('#fire')).to_contain_text('Rate limit reached · retry after 30s.')
                expect(page.locator('#firms')).to_be_enabled()
                expect(page.locator('#firms')).to_have_text('Retry detections')
                page.locator('#firms').click()
                expect(page.locator('#fire')).to_contain_text('1 detections returned')
                expect(page.locator('#firms')).to_have_text('Refresh detections')

                # Verify /mission: 2D context latch, coastal quality_hold, 08-water observed_local_archive fallback, and 390px mobile
                page.goto(origin + '/mission')
                expect(page.locator('nav button')).to_have_count(20)
                page.locator('#geoBtn').click()
                expect(page.locator('#geoBtn')).to_have_attribute('aria-pressed', 'true')
                page.locator('nav button[data-slug="09-landslide"]').click()
                expect(page.locator('#geoBtn')).to_have_attribute('aria-pressed', 'true')
                expect(page.locator('#geo3dBtn')).to_have_attribute('aria-pressed', 'false')

                page.locator('nav button[data-slug="04-coastal"]').click()
                page.locator('#refreshSource').click()
                expect(page.locator('#status')).to_have_text('QUALITY HOLD')
                expect(page.locator('#providerStatus')).to_contain_text('NOAA quality advisory active')

                with patch.object(a, 'live_module', lambda slug: {**a.archive(slug=slug), 'mode': 'archive_fallback', 'provenance': 'observed_local_archive', 'fallback_reason': 'MockFallback'}):
                    page.locator('nav button[data-slug="08-water"]').click()
                    page.locator('#refreshSource').click()
                    expect(page.locator('#providerStatus')).to_contain_text('Provider unavailable · archived fallback')

                page.locator('nav button[data-slug="13-glacier"]').click()
                page.set_viewport_size({'width': 390, 'height': 844})
                page.wait_for_timeout(100)
                assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), '13-glacier overflow on 390px'
                if artifacts_dir:
                    page.screenshot(path=str(artifacts_dir / 'showdown_mission_mobile.png'), full_page=False)
                page.set_viewport_size({'width': 1280, 'height': 800})

                # Verify /admin: 20 rows, shared postgres provider telemetry, Inspect aria-pressed, and 429 snapshot preservation
                page.goto(origin + '/admin')
                expect(page.locator('#total')).to_have_text('20')
                expect(page.locator('#module-list tr')).to_have_count(20)
                inspect_btn = page.locator('#module-list tr').first.locator('button')
                inspect_btn.click()
                expect(inspect_btn).to_have_attribute('aria-pressed', 'true')
                if artifacts_dir:
                    page.screenshot(path=str(artifacts_dir / 'showdown_admin.png'), full_page=False)

                admin_429 = {'hit': False}

                def admin_handler(route):
                    if not admin_429['hit']:
                        admin_429['hit'] = True
                        route.fulfill(status=429, headers={'Retry-After': '45'}, body='rate limited')
                    else:
                        route.continue_()

                page.route('**/api/admin/overview', admin_handler)
                page.locator('#refresh').click()
                expect(page.locator('#request-detail')).to_contain_text('Retry after 45s.')
                expect(page.locator('#module-list tr')).to_have_count(20)

                # Verify /terrain fallback page
                with patch.object(a, 'TERRAIN_FILE', None):
                    page.goto(origin + '/terrain')
                    expect(page.locator('nav.top-links a[href="/workspace"]')).to_be_visible()
                    expect(page.locator('#terrain-standalone canvas')).to_be_visible()
                    if artifacts_dir:
                        page.screenshot(path=str(artifacts_dir / 'showdown_terrain.png'), full_page=False)

                # Verify /logout revokes session in real PGlite DB cleanly
                with patch.dict(os.environ, {'VERCEL': '1'}):
                    assert ctx.request.post(origin + '/logout', headers={'origin': origin}).status == 403
                lo_res = ctx.request.post(origin + '/logout', headers={'origin': origin}, max_redirects=0)
                assert lo_res.status == 303 and lo_res.headers.get('location') == '/', (lo_res.status, lo_res.headers)
                assert ctx.request.get(origin + '/api/admin/overview', headers={'cookie': f'cx_sid={sid}'}).status == 401

                assert not same_origin_failed, f'same_origin_failed={same_origin_failed}'
                assert not page_errors, f'page_errors={page_errors}'
                assert not bad_reqs, f'bad_reqs={bad_reqs}'
                print(
                    f'PASS Showdown Browser E2E (VERCEL=1 fail-closed + 20 routes + 7 detail selectors, '
                    f'durable PGlite RPC, 429/retry, mobile 390px, /admin, /mission, /terrain, '
                    f'blocked_external={len(external_blocked)}, 0 same-origin failures)'
                )
            finally:
                browser.close()
    finally:
        if server is not None:
            server.should_exit = True
        if th is not None:
            th.join(5)
        _stop_proc(pg_proc)
        os.environ.pop('CORTEX_STATE_URL', None)
        os.environ.pop('CORTEX_STATE_TOKEN', None)
        os.environ.pop('CORTEX_REQUIRE_DURABLE_STATE', None)
        os.environ.pop('VERCEL', None)
        import shutil
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--artifacts-dir', type=Path, default=None)
    ns = parser.parse_args()
    if ns.artifacts_dir:
        ns.artifacts_dir.mkdir(parents=True, exist_ok=True)
    main(ns.artifacts_dir)
