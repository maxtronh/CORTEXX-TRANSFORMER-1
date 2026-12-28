"""Offline transport tests for stateless encrypted PKCE auth, RBAC, and hosted fail-closed guards."""
import json
import os
import sys
import time
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

from fastapi.testclient import TestClient

os.environ.setdefault('SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test_only_000000000000')
os.environ.setdefault('CORTEX_SESSION_SECRET', 'test-session-secret-32-chars-minimum-0001')

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

os.environ['CORTEX_OWNER_EMAIL'] = 'owner@example.invalid'

import app  # noqa: E402
import bundle_manifest  # noqa: E402
import shell_bridge  # noqa: E402
import sources  # noqa: E402


def run():
    response = Mock()
    response.json.return_value = {'expires_in': 3600, 'access_token': 'test-only'}
    u = {
        'id': 'fixture',
        'email': 'owner@example.invalid',
        'app_metadata': {'provider': 'google'},
        'email_confirmed_at': 'simulated',
        'is_anonymous': False,
    }
    obs_ids = {2, 3, 4, 5, 6, 9, 15, 17}
    fake_rows = [
        {
            'project_id': p,
            'source': 'NASA_POWER' if p != 4 else 'NOAA_COOPS',
            'provenance': 'observed',
            'observed_at': '2024-08-01T00:00:00+00:00',
            'retrieved_at': '2026-12-24T04:50:33+00:00',
            'fresh_until': None,
        }
        for p in sorted(obs_ids)
    ] + [
        {'project_id': p, 'source': 'none', 'provenance': 'unknown', 'observed_at': None, 'retrieved_at': None, 'fresh_until': None}
        for p in range(1, 21)
        if p not in obs_ids
    ]

    with (
        TestClient(app.app, base_url=app.ORIGIN, follow_redirects=False) as c,
        patch.object(app, 'google', return_value=True),
        patch.object(app.httpx, 'post', return_value=response) as exchange,
        patch.object(app, 'get', return_value=u),
        patch.object(app.httpx, 'head', return_value=Mock(is_success=False, status_code=404)),
    ):
        def begin():
            r = c.post('/login', headers={'origin': app.ORIGIN})
            opts = parse_qs(urlsplit(r.headers['location']).query)
            assert opts['code_challenge_method'] == ['s256'] and opts['redirect_to'] == [app.CALLBACK]

        def finish():
            return c.get('/auth/callback?code=simulated')

        assert finish().headers['location'] == '/?blocked' and not exchange.called
        for field, value in [('email', 'wrong@example.invalid'), ('is_anonymous', True), ('app_metadata', {'provider': 'email'})]:
            with patch.dict(u, {field: value}):
                begin()
                assert finish().headers['location'] == '/?blocked'
                assert c.get('/workspace').status_code == 401
                assert c.get('/api/archive').status_code == 401
                assert c.get('/api/terrain-grid').status_code == 401
                assert c.get('/api/live/04-coastal').status_code == 401
        print('PASS callback requires flow, verified owner and Google provider')

        begin()
        r = finish()
        assert r.headers['location'] == '/workspace' and 'HttpOnly' in r.headers['set-cookie']
        # Flow cookie cannot be replayed once consumed
        assert finish().headers['location'] == '/?blocked'

        # Stateless persistence across simulated cold restart (clearing in-memory warm caches)
        app._USED_FLOWS.clear()
        app._REVOKED_JTIS.clear()
        assert c.get('/api/status').json()['status'] == 404
        assert c.get('/viewer3d.js').status_code == 200
        tg = c.get('/api/terrain-grid')
        assert tg.status_code == 200 and tg.json()['grid_size'] == 65
        arc = c.get('/api/archive')
        assert arc.status_code == 200
        body = arc.json()
        assert set(body['items']) == {
            '02-agriculture', '03-flood', '04-coastal', '05-urban-heat', '06-air-quality',
            '08-water', '09-landslide', '13-glacier', '15-dust', '16-ocean', '17-solar', '20-urban-growth',
        }
        assert len(body['catalog']) == 20
        for slug in ('08-water', '09-landslide', '13-glacier', '16-ocean', '20-urban-growth'):
            assert c.get('/api/archive/' + slug).status_code == 200
        assert c.get('/api/archive/07-neo').status_code == 404
        assert c.get('/api/live/07-neo').status_code == 404
        assert c.get('/api/archive?x=1').status_code == 400
        for slug in app.SOURCE_SLUGS:
            assert c.get('/platform/projects/' + slug).status_code == 200
        # Cross-purpose tamper: cx_flow sealed cookie must never unlock cx_sid
        bad_client = TestClient(app.app, base_url=app.ORIGIN)
        bad_client.cookies.set('cx_sid', app.seal_cookie('flow', {'v': 'x', 'cb': app.CALLBACK}, 300))
        assert bad_client.get('/workspace').status_code == 401
        bad_client.cookies.set('cx_sid', 'tampered-cookie-value')
        assert bad_client.get('/api/archive').status_code == 401
        print('PASS stateless encrypted cookie, tamper rejection, archive/live bounds, and 13 protected routes')

        with (
            patch.object(app.httpx, 'head', return_value=Mock(is_success=True, status_code=200)),
            patch.object(app, 'status_rows', return_value={'rows': fake_rows, 'counts': {'observed': 8, 'fixture': 0, 'unknown': 12}, 'total': 20, 'complete': True, 'missing_project_ids': []}),
        ):
            st = c.get('/api/status').json()
            assert st['status'] == 200 and st['total'] == 20 and st['counts'] == {'observed': 8, 'fixture': 0, 'unknown': 12}
        print('PASS authenticated 20-row metadata projection (8 observed, 12 unknown)')

        # Rate-limit guard test on FIRMS
        sources._RATE.clear()
        with patch.object(app, 'fires', return_value={'rows': [], 'retrieved': '2026-12-24T00:00:00+00:00', 'source': 'VIIRS_NOAA20_NRT'}):
            for _ in range(6):
                assert c.post('/api/firms', headers={'origin': app.ORIGIN}).status_code == 200
            r429 = c.post('/api/firms', headers={'origin': app.ORIGIN})
            assert r429.status_code == 429 and 'Retry-After' in r429.headers
        sources._RATE.clear()
        print('PASS FIRMS rate limiting (429 Retry-After)')

        # Logout invalidates cookie even if replayed on same worker
        sid_before = c.cookies.get('cx_sid')
        c.post('/logout', headers={'origin': app.ORIGIN})
        assert c.get('/api/session').status_code == 401
        replay = TestClient(app.app, base_url=app.ORIGIN)
        replay.cookies.set('cx_sid', sid_before)
        assert replay.get('/workspace').status_code == 401

        begin()
        finish()
        with patch('app.time.time', return_value=time.time() + 4000):
            assert c.get('/workspace').status_code == 401
        print('PASS logout revocation and expiry')

    # Hosted Vercel fail-closed without durable state config (503 + CORTEX_STATE_URL missing)
    with patch.dict(os.environ, {'VERCEL': '1', 'VERCEL_URL': 'cortexx-test.vercel.app', 'CORTEX_SESSION_SECRET': ''}, clear=False):
        with TestClient(app.app, base_url='https://cortexx-test.vercel.app') as hc:
            hz = hc.get('/api/healthz')
            assert hz.status_code == 200 and hz.json()['auth_ready'] is False
            assert 'CORTEX_SESSION_SECRET' in hz.json()['missing_env']
            assert 'CORTEX_STATE_URL' in hz.json()['missing_env']
            assert 'CORTEX_STATE_TOKEN' in hz.json()['missing_env']
            assert hc.get('/api/status').status_code == 503
            assert hc.get('/workspace').status_code == 503
            assert hc.get('/', headers={'accept': 'text/html'}).status_code == 503

    # Hosted parity backed by real local PGlite RPC (via HTTPS URL adapter) + fail-closed HTTP scheme checks
    import tempfile
    import shutil
    from durable_state_test import STATE_TOKEN as DURABLE_TOKEN, _start_pg_bridge, _stop_proc
    import durable_state

    pg_dir = Path(tempfile.mkdtemp(prefix='cortex-auth-pg-'))
    pg_proc = None
    try:
        pg_proc, pg_http_url = _start_pg_bridge(pg_dir)
        real_post = durable_state.httpx.post

        def _https_adapter(url, *args, **kwargs):
            s = str(url)
            if '/auth/v1/token' in s:
                return response
            if s.startswith('https://state.cortex-test.invalid/rpc/'):
                return real_post(pg_http_url + '/rpc/' + s.split('/rpc/', 1)[1], *args, **kwargs)
            return real_post(url, *args, **kwargs)

        with patch.dict(
            os.environ,
            {
                'VERCEL': '1',
                'VERCEL_URL': 'cortexx-test.vercel.app',
                'CORTEX_SESSION_SECRET': 'vercel-hosted-secret-with-more-than-32-chars',
                'SUPABASE_PUBLISHABLE_KEY': 'sb_publishable_test_only_000000000000',
                'CORTEX_STATE_URL': 'https://state.cortex-test.invalid',
                'CORTEX_STATE_TOKEN': DURABLE_TOKEN,
            },
            clear=False,
        ), patch.object(durable_state.httpx, 'post', side_effect=_https_adapter):
            with TestClient(app.app, base_url='https://cortexx-test.vercel.app', follow_redirects=False) as hc, patch.object(app, 'google', return_value=True):
                assert hc.get('/api/healthz').json()['auth_ready'] is True
                lr = hc.post('/login', headers={'origin': 'https://cortexx-test.vercel.app'})
                assert lr.status_code == 303
                assert 'Secure' in lr.headers['set-cookie'] and 'HttpOnly' in lr.headers['set-cookie']
                opts = parse_qs(urlsplit(lr.headers['location']).query)
                assert opts['redirect_to'] == ['https://cortexx-test.vercel.app/auth/callback']
                assert hc.get('/api/healthz', headers={'host': 'evil.example'}).status_code == 400
                assert hc.get('/api/healthz', headers={'host': 'cortex-evil-attacker.vercel.app'}).status_code == 400

                hz_ok = hc.get('/api/healthz').json()
                assert hz_ok['bundle_verified'] is True and hz_ok['modules_total'] == 20 and hz_ok['durable_state_ready'] is True
                assert hz_ok['expected_callback'] == 'https://cortexx-test.vercel.app/auth/callback'
                assert hz_ok['ui_js_sha256'] == bundle_manifest.verify_bundle()['ui_js_sha256']
                with patch.object(app, 'get', return_value=u):
                    cb = hc.get('/auth/callback?code=hosted-pkce-code')
                    assert cb.status_code == 303 and cb.headers['location'] == '/workspace'
                    assert 'Secure' in cb.headers['set-cookie'] and 'HttpOnly' in cb.headers['set-cookie']
                    assert hc.get('/workspace').status_code == 200
                    ui_resp = hc.get('/ui.js')
                    assert ui_resp.status_code == 200 and len(ui_resp.content) == (ROOT / 'shared/protected/ui.js').stat().st_size
                    for slug in shell_bridge.slugs:
                        r_mod = hc.get('/platform/projects/' + slug)
                        assert r_mod.status_code == 200 and 'Synthetic preview asset omitted' not in r_mod.text, slug
                    assert hc.get('/workspace?project=07-neo').headers['location'] == '/platform/projects/07-neo'
                    assert hc.get('/platform/preview/03-flood').status_code == 200
                    blocked_page = hc.get('/?blocked')
                    assert blocked_page.status_code == 200 and 'Sign-in blocked' in blocked_page.text
                    assert hc.post('/logout', headers={'origin': 'https://cortexx-test.vercel.app'}).status_code == 303
                    assert hc.get('/workspace').status_code == 401
    finally:
        _stop_proc(pg_proc)
        shutil.rmtree(pg_dir, ignore_errors=True)

    # Malformed origin/state URL rejection and local durable fail-closed on invalid state URL
    bad_supabase_urls = [
        '', '   ', 'http://insecure.supabase.co', 'https://evil.com#@foo', 'https://user@evil.com',
        'https://user:pass@evil.com', 'https://evil.com\\@good.com', 'https://evil.com:0',
        'https://evil.com:70000', 'https://evil.com:abc', 'https://evil.com/path', 'https://evil.com?x=1',
        'https://evil.com#frag', 'https://evil.com with space', 'https://*.supabase.co',
        'https://', 'ftp://evil.com',
    ]
    for bad in bad_supabase_urls:
        with patch.dict(os.environ, {'SUPABASE_URL': bad}, clear=False):
            assert app._safe_supabase_url() is None, bad
            try:
                sources.supabase_origin()
            except ValueError:
                pass
            else:
                raise AssertionError('supabase_origin accepted ' + repr(bad))
    with patch.dict(os.environ, {'SUPABASE_URL': 'https://Example.COM/'}, clear=False):
        assert app.supabase_url() == 'https://example.com'
        assert sources.supabase_origin() == 'https://example.com'
    for bad_host in (
        '', '*', '*.vercel.app', 'https://user@host.example', 'https://host.example\\@evil',
        'https://host.example:99999', 'http://host.example?x=1', 'host.example/path',
        'host:0', 'host:70000', 'host@evil', 'evil.com#x', 'evil.com?x',
    ):
        assert app._normalize_host(bad_host) is None, bad_host
    for good_host, expected_host in (
        ('127.0.0.1:8000', '127.0.0.1:8000'),
        ('app.example.com', 'app.example.com'),
        ('https://App.Example.com/', 'app.example.com'),
        ('http://localhost:3000/', 'localhost:3000'),
    ):
        assert app._normalize_host(good_host) == expected_host, good_host

    bad_state_urls = [
        '', '   ', '*', 'https://*.example.test', 'https://user@state.example.test',
        'https://user:pass@state.example.test', 'https://state.example.test\\@evil.test',
        'https://state.example.test:0', 'https://state.example.test:99999',
        'https://state.example.test:abc', 'https://state.example.test?x=1',
        'https://state.example.test#frag', 'https://state.example.test/a//b',
        'https://state.example.test/../x', 'ftp://state.example.test', 'http://state.example.test',
        'https://state.example.test with space', 'https://', 'http://127.0.0.1.evil.test',
    ]
    for bad in bad_state_urls:
        with patch.dict(
            os.environ,
            {
                'VERCEL': '', 'VERCEL_ENV': '', 'CORTEX_HOSTED': '',
                'CORTEX_STATE_URL': bad, 'CORTEX_STATE_TOKEN': DURABLE_TOKEN,
                'SUPABASE_PUBLISHABLE_KEY': 'sb_publishable_test_only_000000000000',
                'CORTEX_SESSION_SECRET': 'test-session-secret-for-product-operations-0001',
                'CORTEX_OWNER_EMAIL': 'owner@example.invalid',
                'SUPABASE_URL': 'https://example.com',
            },
            clear=False,
        ):
            assert durable_state.valid_state_url() is None, bad
            assert durable_state.active() is True
            assert durable_state.durable_missing() == ['CORTEX_STATE_URL']
            with TestClient(app.app, base_url=app.ORIGIN) as hc:
                hz = hc.get('/api/healthz').json()
                assert hz['auth_ready'] is False and hz['durable_state_ready'] is False and hz['durable_state_mode'] == 'unconfigured'
                assert 'CORTEX_STATE_URL' in hz['missing_env']
                assert hc.get('/api/archive').status_code == 503
                assert hc.get('/workspace').status_code == 503
    with patch.dict(
        os.environ,
        {
            'VERCEL': '', 'VERCEL_ENV': '', 'CORTEX_HOSTED': '',
            'CORTEX_STATE_TOKEN': DURABLE_TOKEN,
        },
        clear=False,
    ):
        for good_url, expected_url in (
            ('https://state.example.test', 'https://state.example.test'),
            ('https://state.example.test/path/', 'https://state.example.test/path'),
            ('http://127.0.0.1:8080/', 'http://127.0.0.1:8080'),
            ('http://[::1]:8080', 'http://[::1]:8080'),
            ('http://localhost:1234', 'http://localhost:1234'),
        ):
            os.environ['CORTEX_STATE_URL'] = good_url
            assert durable_state.valid_state_url() == expected_url, good_url
        with patch.dict(os.environ, {'VERCEL': '1'}, clear=False):
            for hosted_bad in ('http://127.0.0.1:8080', 'http://[::1]:8080', 'http://localhost:1234'):
                os.environ['CORTEX_STATE_URL'] = hosted_bad
                assert durable_state.valid_state_url() is None, hosted_bad
    print('PASS malformed SUPABASE_URL/host/CORTEX_STATE_URL rejection and local durable fail-closed')

    # Hosted fail-closed checks for wildcard CORTEX_ALLOWED_HOSTS, bad SUPABASE_URL, invalid CORTEX_OWNER_EMAIL, short secret, non-HTTPS/missing durable state, incomplete bundle
    base_hosted = {
        'VERCEL': '1',
        'VERCEL_URL': 'cortexx-test.vercel.app',
        'CORTEX_SESSION_SECRET': 'vercel-hosted-secret-with-more-than-32-chars',
        'SUPABASE_PUBLISHABLE_KEY': 'sb_publishable_test_only_000000000000',
        'CORTEX_STATE_URL': 'https://state.cortex-test.invalid',
        'CORTEX_STATE_TOKEN': DURABLE_TOKEN,
    }
    for bad_key, bad_env in [
        ('CORTEX_ALLOWED_HOSTS', {**base_hosted, 'CORTEX_ALLOWED_HOSTS': '*'}),
        ('CORTEX_ALLOWED_HOSTS', {**base_hosted, 'CORTEX_ALLOWED_HOSTS': '*.vercel.app'}),
        ('SUPABASE_URL', {**base_hosted, 'SUPABASE_URL': 'http://insecure.supabase.co'}),
        ('SUPABASE_URL', {**base_hosted, 'SUPABASE_URL': 'https://evil.com#@foo'}),
        ('CORTEX_OWNER_EMAIL', {**base_hosted, 'CORTEX_OWNER_EMAIL': ''}),
        ('CORTEX_OWNER_EMAIL', {**base_hosted, 'CORTEX_OWNER_EMAIL': 'not-an-email'}),
        ('CORTEX_SESSION_SECRET', {**base_hosted, 'CORTEX_SESSION_SECRET': 'too-short-secret'}),
        ('CORTEX_STATE_URL', {**base_hosted, 'CORTEX_STATE_URL': 'http://127.0.0.1:8000'}),
        ('CORTEX_STATE_URL', {**base_hosted, 'CORTEX_STATE_URL': ''}),
        ('CORTEX_STATE_TOKEN', {**base_hosted, 'CORTEX_STATE_TOKEN': 'too-short'}),
    ]:
        with patch.dict(os.environ, bad_env, clear=False):
            with TestClient(app.app, base_url='https://cortexx-test.vercel.app') as hc:
                hz = hc.get('/api/healthz').json()
                assert hz['auth_ready'] is False and bad_key in hz['missing_env'], (bad_key, hz)
                assert hc.get('/api/status').status_code == 503
                assert hc.get('/', headers={'accept': 'text/html'}).status_code == 503

    with patch.dict(os.environ, base_hosted, clear=False), \
            patch('app.bundle_status', return_value={
                'ok': False, 'files_expected': 97, 'files_verified': 95, 'total_bytes': 400000,
                'manifest_sha256': 'x', 'ui_js_sha256': 'bad', 'missing_files': ['projects/08-water/demo/index.html'],
                'mismatched_files': ['shared/protected/ui.js'], 'incomplete_modules': ['08-water'],
            }):
        with TestClient(app.app, base_url='https://cortexx-test.vercel.app') as hc:
            hz = hc.get('/api/healthz').json()
            assert hz['ok'] is False and hz['bundle_verified'] is False and hz['auth_ready'] is False
            r503 = hc.get('/workspace')
            assert r503.status_code == 503 and json.loads(r503.content)['error'] == 'bundle_incomplete'

    import main as root_entrypoint
    assert root_entrypoint.app is app.app
    print('PASS hosted HTTPS fail-closed guards, wildcard rejection, full hosted callback/20-route parity, and root entrypoint')


if __name__ == '__main__':
    run()
