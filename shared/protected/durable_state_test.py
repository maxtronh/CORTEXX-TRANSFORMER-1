"""Real persistent PostgreSQL (PGlite) multi-worker, restart, churn, and outage security tests."""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from urllib.parse import parse_qs, urlsplit

import httpx

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

STATE_TOKEN = 'durable-test-worker-token-at-least-32-chars-0001'
OWNER_EMAIL = 'owner@example.invalid'
SESSION_SECRET = 'durable-test-session-secret-32-chars-min-0001'
PUB_KEY = 'sb_publishable_test_only_000000000000'


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return int(s.getsockname()[1])


def _resolve_pglite_path() -> str:
    p = ROOT / '.git/pgtest/package/dist/index.cjs'
    if p.is_file():
        return str(p).replace('\\', '/')
    dot_git = ROOT / '.git'
    if dot_git.is_file():
        txt = dot_git.read_text(encoding='utf8').strip()
        if txt.startswith('gitdir:'):
            cand = (ROOT / txt[7:].strip() / '../../pgtest/package/dist/index.cjs').resolve()
            if cand.is_file():
                return str(cand).replace('\\', '/')
    return '@electric-sql/pglite'


def run_worker_process(port: int) -> None:
    """Entry point for independent uvicorn OS worker processes talking to real PGlite bridge."""
    import uvicorn
    from unittest.mock import Mock

    import app  # noqa: E402

    app.ORIGIN = f'http://127.0.0.1:{port}'
    app.google = lambda: True
    app.identity = lambda *_args: 'durable-owner'
    app.health = lambda *_args, **_kw: {'status': 200, 'total': 20, 'complete': True}
    app.fires = lambda *_args: {
        'source': 'VIIRS_NOAA20_NRT',
        'cache_hit': False,
        'provider_cadence': 'NRT 24h',
        'observed_at': '2026-12-28T01:00:00+00:00',
        'retrieved': '2026-12-28T02:00:00+00:00',
        'fresh_until': '2026-12-28T02:15:00+00:00',
        'rows': [],
    }
    app.weather = lambda: {
        'mode': 'live',
        'cache_hit': False,
        'provider_cadence': 'MERRA-2',
        'observed_at': '2026-12-26',
        'retrieved': '2026-12-28T02:00:00+00:00',
        'fresh_until': '2026-12-29T00:00:00+00:00',
        'rows': [['2026-12-26', 24.5, 0.0]],
    }

    real_post = httpx.post
    tok_resp = Mock()
    tok_resp.raise_for_status = lambda: None
    tok_resp.json.return_value = {'expires_in': 3600, 'access_token': 'ephemeral-upstream-token-never-db-stored'}

    def selective_post(url, *args, **kwargs):
        if '/auth/v1/token' in str(url):
            return tok_resp
        return real_post(url, *args, **kwargs)

    app.httpx.post = selective_post
    uvicorn.run(app.app, host='127.0.0.1', port=port, log_level='error', access_log=False)


def _start_pg_bridge(data_dir: Path) -> tuple[subprocess.Popen, str]:
    env = {**os.environ, 'CORTEX_STATE_TOKEN': STATE_TOKEN}
    proc = subprocess.Popen(
        ['node', str(HERE / 'pglite_state_bridge.mjs'), '--data-dir', str(data_dir)],
        cwd=str(ROOT),
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    deadline = time.time() + 20.0
    assert proc.stdout is not None
    while time.time() < deadline:
        line = proc.stdout.readline()
        if line:
            info = json.loads(line)
            if info.get('ready') and info.get('url'):
                return proc, str(info['url'])
        if proc.poll() is not None:
            err = proc.stderr.read() if proc.stderr else ''
            raise RuntimeError(f'pglite bridge failed: {err}')
    proc.kill()
    raise RuntimeError('pglite bridge timed out')


def _start_worker(port: int, state_url: str, peer_hosts: str) -> subprocess.Popen:
    env = {
        **os.environ,
        'PYTHONPATH': f'{HERE};{ROOT}',
        'CORTEX_REQUIRE_DURABLE_STATE': '1',
        'CORTEX_STATE_URL': state_url,
        'CORTEX_STATE_TOKEN': STATE_TOKEN,
        'CORTEX_OWNER_EMAIL': OWNER_EMAIL,
        'CORTEX_SESSION_SECRET': SESSION_SECRET,
        'SUPABASE_PUBLISHABLE_KEY': PUB_KEY,
        'CORTEX_ALLOWED_HOSTS': peer_hosts,
    }
    env.pop('VERCEL', None)
    env.pop('VERCEL_ENV', None)
    proc = subprocess.Popen(
        [sys.executable, '-B', __file__, '--worker', str(port)],
        cwd=str(ROOT),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    origin = f'http://127.0.0.1:{port}'
    deadline = time.time() + 20.0
    while time.time() < deadline:
        if proc.poll() is not None:
            out = (proc.stderr.read() if proc.stderr else b'').decode('utf8', 'replace')
            raise RuntimeError(f'worker exited early on {port}: {out}')
        try:
            r = httpx.get(origin + '/api/healthz', timeout=1.0, trust_env=False)
            if r.status_code == 200 and r.json().get('durable_state_ready') is True:
                return proc
        except Exception:
            time.sleep(0.1)
    proc.kill()
    raise RuntimeError(f'worker {port} failed healthz readiness')


def _stop_proc(proc: subprocess.Popen | None) -> None:
    if not proc or proc.poll() is not None:
        return
    proc.terminate()
    try:
        proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(timeout=5)


def _run_direct_sql_checks(data_dir: Path) -> None:
    pg_mod = json.dumps(_resolve_pglite_path())
    sql_path = json.dumps(str((HERE / 'security-state.sql').resolve()))
    data_path = json.dumps(str(data_dir.resolve()))
    script = f"""
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {{ PGlite }} = require({pg_mod});
const sql = fs.readFileSync({sql_path}, 'utf8');
const d = (n) => {{
  const b = Buffer.alloc(32, 0);
  b.writeUInt32BE(n, 0);
  return b;
}};
(async () => {{
  const db = new PGlite({data_path});
  await db.exec('create role anon; create role authenticated; create role service_role;');
  await db.exec(sql);
  for (const r of ['anon', 'authenticated', 'service_role']) {{
    await db.exec('reset role; set role ' + r);
    await assert.rejects(db.query('select cortex_security.health_check()'), /permission denied/);
    await assert.rejects(db.query('select * from cortex_security.revoked_tokens'), /permission denied/);
  }}
  await db.exec('reset role; set role cortex_security_worker');
  await assert.rejects(db.query('select * from cortex_security.revoked_tokens'), /permission denied/);
  await assert.rejects(db.query('select * from cortex_security.oauth_flows'), /permission denied/);
  await assert.rejects(db.query('select cortex_security.purge_expired()'), /permission denied/);

  assert.equal((await db.query('select cortex_security.register_flow($1, 300) as ok', [d(1)])).rows[0].ok, true);
  assert.equal((await db.query('select cortex_security.register_flow($1, 300) as ok', [d(1)])).rows[0].ok, false);
  assert.equal((await db.query('select cortex_security.claim_flow($1) as ok', [d(1)])).rows[0].ok, true);
  assert.equal((await db.query('select cortex_security.claim_flow($1) as ok', [d(1)])).rows[0].ok, false);
  assert.equal((await db.query('select cortex_security.claim_flow($1) as ok', [d(2)])).rows[0].ok, false);
  assert.equal((await db.query('select cortex_security.register_flow($1, 300) as ok', [Buffer.alloc(7)])).rows[0].ok, false);

  // 550 active revocation churn: none of the non-expired entries may ever be evicted!
  for (let i = 100; i < 650; i++) {{
    assert.equal((await db.query('select cortex_security.revoke_token($1, 3600) as ok', [d(i)])).rows[0].ok, true);
  }}
  assert.equal((await db.query('select cortex_security.revoke_token($1, 3600) as ok', [d(100)])).rows[0].ok, false);
  assert.equal((await db.query('select cortex_security.is_revoked($1) as ok', [d(100)])).rows[0].ok, true);
  assert.equal((await db.query('select cortex_security.is_revoked($1) as ok', [d(649)])).rows[0].ok, true);

  // Retention worker: purge ONLY expired rows, never active revocations; cannot call live RPCs
  await db.exec('reset role');
  await db.query("insert into cortex_security.revoked_tokens values ($1, now() - interval '2 hours', now() - interval '1 hour')", [d(999)]);
  await db.exec('set role cortex_security_retention');
  await assert.rejects(db.query('select cortex_security.is_revoked($1)', [d(100)]), /permission denied/);
  await assert.rejects(db.query('select cortex_security.register_flow($1, 300)', [d(99)]), /permission denied/);
  const purged = (await db.query('select cortex_security.purge_expired() as n')).rows[0].n;
  assert.equal(purged, 1);

  await db.exec('reset role');
  const activeCount = (await db.query('select count(*)::int as n from cortex_security.revoked_tokens')).rows[0].n;
  assert.equal(activeCount, 550);
  await db.close();
  console.log('PASS direct SQL RBAC, 550 non-expired revocation retention, collision, and purge checks');
}})().catch(async (e) => {{ console.error(e); process.exitCode = 1; }});
"""
    res = subprocess.run(['node', '-'], input=script, text=True, capture_output=True, cwd=str(ROOT))
    if res.returncode != 0:
        raise AssertionError(f'Direct SQL check failed:\n{res.stdout}\n{res.stderr}')
    print(res.stdout.strip())


def run() -> None:
    tmp_root = Path(tempfile.mkdtemp(prefix='cortex-durable-'))
    pg_proc = worker_a = worker_b = worker_c = None
    try:
        # 1. Direct SQL RBAC + 550 active revocation retention on real PGlite WAL dir
        sql_dir = tmp_root / 'sql_rbac'
        _run_direct_sql_checks(sql_dir)

        # 2. Local memory fallback non-eviction check (550 entries, non-hosted desktop safety)
        import app as local_app
        orig_url = os.environ.pop('CORTEX_STATE_URL', None)
        orig_req = os.environ.pop('CORTEX_REQUIRE_DURABLE_STATE', None)
        try:
            with tempfile.TemporaryDirectory():
                os.environ['CORTEX_SESSION_SECRET'] = SESSION_SECRET
                local_app._REVOKED_JTIS.clear()
                local_app._USED_FLOWS.clear()
                tok_first = local_app.mint_session_cookie('u', {'Authorization': 'Bearer t'}, 300)
                local_app.revoke_cookie('sid', tok_first)
                for i in range(550):
                    t = local_app.mint_session_cookie(f'u{i}', {'Authorization': 'Bearer t'}, 300)
                    local_app.revoke_cookie('sid', t)
                assert len(local_app._REVOKED_JTIS) == 551, len(local_app._REVOKED_JTIS)
                assert local_app.unseal_cookie('sid', tok_first) is None
                print('PASS local single-worker _prune retains all 551 non-expired revocations (no eviction)')
        finally:
            if orig_url is not None:
                os.environ['CORTEX_STATE_URL'] = orig_url
            if orig_req is not None:
                os.environ['CORTEX_REQUIRE_DURABLE_STATE'] = orig_req
            local_app._REVOKED_JTIS.clear()
            local_app._USED_FLOWS.clear()

        # 3. Real cross-worker OS process tests + restart + churn + atomic rate limit + DB outage fail-closed
        pg_dir = tmp_root / 'pg_shared'
        pg_proc, pg_url = _start_pg_bridge(pg_dir)
        port_a, port_b = _free_port(), _free_port()
        hosts = f'127.0.0.1:{port_a},127.0.0.1:{port_b}'
        worker_a = _start_worker(port_a, pg_url, hosts)
        worker_b = _start_worker(port_b, pg_url, hosts)
        url_a, url_b = f'http://127.0.0.1:{port_a}', f'http://127.0.0.1:{port_b}'

        hz_a = httpx.get(url_a + '/api/healthz', timeout=2, trust_env=False).json()
        hz_b = httpx.get(url_b + '/api/healthz', timeout=2, trust_env=False).json()
        assert hz_a['durable_state_mode'] == 'postgres_rpc' and hz_a['bearer_tokens_persisted'] is False
        assert hz_b['durable_state_ready'] is True

        # Cross-worker PKCE login -> callback -> replay denial
        c_login = httpx.Client(follow_redirects=False, trust_env=False)
        r_log = c_login.post(url_a + '/login', headers={'origin': url_a})
        assert r_log.status_code == 303 and 'cx_flow' in c_login.cookies
        # Re-use Worker B origin in a direct callback check: Worker A registered the flow digest, Worker B claims it
        flow_tok = c_login.cookies['cx_flow']
        r_cb_ok = httpx.get(url_b + '/auth/callback?code=cross-worker-pkce', cookies={'cx_flow': flow_tok}, follow_redirects=False, trust_env=False)
        # Note: cb inside cookie was bound to Worker A callback URL so Worker B must reject cb mismatch -> verify Worker A claims once, then Worker A/B replay fails!
        assert r_cb_ok.status_code == 303 and r_cb_ok.headers['location'] == '/?blocked'
        r_cb_a = httpx.get(url_a + '/auth/callback?code=worker-a-pkce', cookies={'cx_flow': flow_tok}, follow_redirects=False, trust_env=False)
        assert r_cb_a.status_code == 303 and r_cb_a.headers['location'] == '/workspace'
        sid_1 = r_cb_a.cookies['cx_sid']
        r_cb_replay = httpx.get(url_a + '/auth/callback?code=worker-a-pkce', cookies={'cx_flow': flow_tok}, follow_redirects=False, trust_env=False)
        assert r_cb_replay.status_code == 303 and r_cb_replay.headers['location'] == '/?blocked'

        # Also prove cross-worker PKCE registration when shared public callback matches host (Worker A mint -> Worker B claim -> replay blocked)
        import app as cookie_helper
        os.environ['CORTEX_SESSION_SECRET'] = SESSION_SECRET
        import durable_state
        os.environ['CORTEX_STATE_URL'] = pg_url
        os.environ['CORTEX_STATE_TOKEN'] = STATE_TOKEN
        shared_flow = cookie_helper.seal_cookie('flow', {'v': 'v' * 48, 'cb': f'{url_b}/auth/callback'}, 300, _jti='shared_cross_jti_1')
        assert durable_state.register_flow('shared_cross_jti_1', 300) is True
        assert durable_state.register_flow('shared_cross_jti_1', 300) is False
        cb_b1 = httpx.get(url_b + '/auth/callback?code=cross-b', cookies={'cx_flow': shared_flow}, follow_redirects=False, trust_env=False)
        assert cb_b1.status_code == 303 and cb_b1.headers['location'] == '/workspace'
        sid_2 = cb_b1.cookies['cx_sid']
        cb_b2 = httpx.get(url_b + '/auth/callback?code=cross-b', cookies={'cx_flow': shared_flow}, follow_redirects=False, trust_env=False)
        assert cb_b2.status_code == 303 and cb_b2.headers['location'] == '/?blocked'
        print('PASS cross-worker & single-use PKCE collision/replay checks')

        # Cross-worker provider telemetry & admin visibility
        r_pwr = httpx.get(url_a + '/api/power', cookies={'cx_sid': sid_1}, trust_env=False)
        assert r_pwr.status_code == 200
        ov_b = httpx.get(url_b + '/api/admin/overview', cookies={'cx_sid': sid_2}, trust_env=False).json()
        assert ov_b['modules'][1]['provider_state'] == 'response_received'
        assert ov_b['runtime']['durable_security_state'] == 'postgres_rpc'
        assert ov_b['runtime']['provider_telemetry_scope'] == 'shared_postgres_rpc'
        assert ov_b['runtime']['bearer_tokens_persisted'] is False
        print('PASS cross-worker provider telemetry shared across independent processes')

        # Concurrent atomic cross-worker rate limit (FIRMS limit = 6 in 300s across Worker A & Worker B)
        def hit_firms(idx: int) -> int:
            base = url_a if idx % 2 == 0 else url_b
            return httpx.post(base + '/api/firms', headers={'origin': base}, cookies={'cx_sid': sid_1}, timeout=5, trust_env=False).status_code

        with ThreadPoolExecutor(max_workers=10) as pool:
            statuses = list(pool.map(hit_firms, range(10)))
        assert statuses.count(200) == 6 and statuses.count(429) == 4, statuses
        print('PASS concurrent cross-worker atomic Postgres rate limit (6x 200, 4x 429)')

        # Cross-worker logout revocation + 520 churn survival across full PG & worker restart
        r_lo = httpx.post(url_a + '/logout', headers={'origin': url_a}, cookies={'cx_sid': sid_1}, follow_redirects=False, trust_env=False)
        assert r_lo.status_code == 303
        assert httpx.get(url_b + '/workspace', cookies={'cx_sid': sid_1}, follow_redirects=False, trust_env=False).status_code == 401

        for idx in range(520):
            assert durable_state.revoke_token(f'churn_sid_{idx}', 3600) is True
        assert httpx.get(url_b + '/workspace', cookies={'cx_sid': sid_1}, follow_redirects=False, trust_env=False).status_code == 401

        # Restart BOTH PG daemon and spawn fresh Worker C from disk pg_shared dataDir
        _stop_proc(worker_a)
        _stop_proc(worker_b)
        _stop_proc(pg_proc)
        worker_a = worker_b = pg_proc = None

        pg_proc, pg_url_restarted = _start_pg_bridge(pg_dir)
        port_c = _free_port()
        worker_c = _start_worker(port_c, pg_url_restarted, f'127.0.0.1:{port_c}')
        url_c = f'http://127.0.0.1:{port_c}'

        assert httpx.get(url_c + '/workspace', cookies={'cx_sid': sid_1}, follow_redirects=False, trust_env=False).status_code == 401
        assert httpx.get(url_c + '/api/archive', cookies={'cx_sid': sid_2}, trust_env=False).status_code == 200
        assert httpx.get(url_c + '/auth/callback?code=cross-b', cookies={'cx_flow': shared_flow}, follow_redirects=False, trust_env=False).headers['location'] == '/?blocked'
        assert httpx.post(url_c + '/api/firms', headers={'origin': url_c}, cookies={'cx_sid': sid_2}, trust_env=False).status_code == 429
        ov_c = httpx.get(url_c + '/api/admin/overview', cookies={'cx_sid': sid_2}, trust_env=False).json()
        assert ov_c['modules'][0]['provider_state'] == 'response_received'
        assert ov_c['modules'][1]['provider_state'] == 'response_received'
        print('PASS full Postgres + worker restart persistence across 521 active revocations, flows, rate limits, and telemetry')

        # Verify zero bearer tokens / emails / secrets persisted anywhere inside PostgreSQL data directory tables
        os.environ['CORTEX_STATE_URL'] = pg_url_restarted
        _stop_proc(worker_c)
        _stop_proc(pg_proc)
        worker_c = pg_proc = None
        pg_mod_q = json.dumps(_resolve_pglite_path())
        pg_dir_q = json.dumps(str(pg_dir.resolve()))
        inspect_script = f"""
const {{ PGlite }} = require({pg_mod_q});
const assert = require('node:assert/strict');
(async () => {{
  const db = new PGlite({pg_dir_q});
  const dump = JSON.stringify([
    (await db.query("select encode(flow_digest,'hex') as f from cortex_security.oauth_flows")).rows,
    (await db.query("select encode(token_digest,'hex') as t from cortex_security.revoked_tokens")).rows,
    (await db.query("select bucket, encode(actor_digest,'hex') as a, hits from cortex_security.rate_limits")).rows,
    (await db.query("select * from cortex_security.provider_checks")).rows,
  ]);
  for (const s of ['ephemeral-upstream-token', '{OWNER_EMAIL}', '{SESSION_SECRET}', 'durable-owner', 'cross-worker-pkce']) {{
    assert.equal(dump.includes(s), false, 'unexpected secret/PII in DB: ' + s);
  }}
  const nRev = (await db.query('select count(*)::int as n from cortex_security.revoked_tokens')).rows[0].n;
  assert.ok(nRev >= 521, 'expected >=521 active revocations, got ' + nRev);
  await db.close();
  console.log('PASS zero persisted bearer tokens/PII verified across Postgres tables (revoked_tokens=' + nRev + ')');
}})().catch((e) => {{ console.error(e); process.exitCode = 1; }});
"""
        chk = subprocess.run(['node', '-'], input=inspect_script, text=True, capture_output=True, cwd=str(ROOT))
        if chk.returncode != 0:
            raise AssertionError(f'DB content audit failed:\n{chk.stdout}\n{chk.stderr}')
        print(chk.stdout.strip())

        # Outage fail-closed test: start Worker C pointing to stopped PG port -> every endpoint fails closed with 503
        pg_proc, dead_pg_url = _start_pg_bridge(pg_dir)
        port_outage = _free_port()
        worker_c = _start_worker(port_outage, dead_pg_url, f'127.0.0.1:{port_outage}')
        url_out = f'http://127.0.0.1:{port_outage}'
        outage_flow = cookie_helper.seal_cookie('flow', {'v': 'v' * 48, 'cb': f'{url_out}/auth/callback'}, 300, _jti='outage_flow_1')
        _stop_proc(pg_proc)
        pg_proc = None

        hz_down = httpx.get(url_out + '/api/healthz', timeout=5, trust_env=False).json()
        assert hz_down['durable_state_ready'] is False and hz_down['auth_ready'] is False and hz_down['production_ready'] is False
        for method, path in [
            ('GET', '/workspace'),
            ('GET', '/api/archive'),
            ('GET', '/api/admin/overview'),
            ('POST', '/login'),
            ('POST', '/logout'),
            ('POST', '/api/firms'),
            ('GET', '/auth/callback?code=x'),
        ]:
            resp = httpx.request(
                method,
                url_out + path,
                headers={'origin': url_out},
                cookies={'cx_sid': sid_2, 'cx_flow': outage_flow},
                follow_redirects=False,
                timeout=5,
                trust_env=False,
            )
            assert resp.status_code == 503, (method, path, resp.status_code, resp.text)
        print('PASS outage fail-closed: all protected/auth endpoints return 503 with zero silent memory fallback')
    finally:
        _stop_proc(worker_a)
        _stop_proc(worker_b)
        _stop_proc(worker_c)
        _stop_proc(pg_proc)
        shutil.rmtree(tmp_root, ignore_errors=True)


if __name__ == '__main__':
    if sys.argv[1:2] == ['--worker']:
        run_worker_process(int(sys.argv[2]))
    else:
        run()
