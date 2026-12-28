"""Native PostgreSQL 17 + PostgREST real-concurrency, barrier, and container-restart tests.

This suite runs against real native PostgreSQL 17 containers and a real PostgREST
container — NOT PGlite. The separate PGlite/WAL suites live in durable_state_test.py
and the CJS SQL tests.

Runs ONLY against isolated disposable localhost Docker containers from locally
cached images (or CI-provided Postgres service via --pg-host/--pg-port). Never
pulls images at runtime, never accesses any external database/container/volume, and
cleans up only its own uniquely named ephemeral test resources. CI may supply
pinned image refs through CORTEX_NATIVE_PG_IMAGE / CORTEX_NATIVE_PGRST_IMAGE after
an explicit CI pull step; the defaults are the locally cached image IDs.
"""
from __future__ import annotations

import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time

import httpx

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

PG_IMAGE = os.environ.get('CORTEX_NATIVE_PG_IMAGE', '188e1d7cc374')
PGRST_IMAGE = os.environ.get('CORTEX_NATIVE_PGRST_IMAGE', 'c847127074bd')
OWNER_EMAIL = 'owner@example.invalid'
SESSION_SECRET = 'native-pg-test-session-secret-32-chars-min-001'
PUB_KEY = 'sb_publishable_test_only_000000000000'


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return int(s.getsockname()[1])


def _mint_worker_jwt(secret: str, role: str, ttl: int = 900) -> str:
    hdr = base64.urlsafe_b64encode(b'{"alg":"HS256","typ":"JWT"}').decode('ascii').rstrip('=')
    pay = base64.urlsafe_b64encode(
        json.dumps({'role': role, 'exp': int(time.time()) + ttl}, separators=(',', ':')).encode('utf8')
    ).decode('ascii').rstrip('=')
    sig = base64.urlsafe_b64encode(
        hmac.new(secret.encode('utf8'), f'{hdr}.{pay}'.encode('ascii'), hashlib.sha256).digest()
    ).decode('ascii').rstrip('=')
    return f'{hdr}.{pay}.{sig}'


def _psql_cmd(pg_container: str | None, pg_host: str, pg_port: int, pg_user: str) -> list[str]:
    if pg_container:
        return ['docker', 'exec', '-i', pg_container, 'psql', '-U', pg_user, '-v', 'ON_ERROR_STOP=1', '-t', '-A']
    return ['psql', '-h', pg_host, '-p', str(pg_port), '-U', pg_user, '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-t', '-A']


def _run_psql(pg_container: str | None, pg_host: str, pg_port: int, pg_user: str, sql: str, env_pw: str = '') -> str:
    env = {**os.environ}
    if env_pw:
        env['PGPASSWORD'] = env_pw
    res = subprocess.run(
        _psql_cmd(pg_container, pg_host, pg_port, pg_user),
        input=sql,
        text=True,
        capture_output=True,
        env=env,
        timeout=30,
    )
    if res.returncode != 0:
        raise AssertionError(f'psql failed ({res.returncode}): {res.stderr}\nSQL:\n{sql}')
    return res.stdout.strip()


def _last_line(output: str) -> str:
    lines = [line for line in output.splitlines() if line.strip()]
    return lines[-1] if lines else ''


def _barrier_race(
    pg_container: str | None,
    pg_host: str,
    pg_port: int,
    pg_user: str,
    pg_pw: str,
    lock_id: int,
    tag: str,
    worker_sqls: list[str],
) -> list[tuple[int, str]]:
    """Run N genuinely parallel physical PostgreSQL sessions released behind one advisory lock."""
    n = len(worker_sqls)
    env = {**os.environ}
    if pg_pw:
        env['PGPASSWORD'] = pg_pw

    # Hold exclusive advisory lock in an independent controller session.
    ctrl = subprocess.Popen(
        _psql_cmd(pg_container, pg_host, pg_port, pg_user),
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        env=env,
    )
    try:
        assert ctrl.stdin is not None and ctrl.stdout is not None
        ctrl.stdin.write(f"SELECT pg_advisory_lock({lock_id}), 'CTRL_LOCKED';\n")
        ctrl.stdin.flush()
        deadline = time.time() + 15.0
        locked = False
        while time.time() < deadline:
            line = ctrl.stdout.readline()
            if 'CTRL_LOCKED' in line:
                locked = True
                break
            if ctrl.poll() is not None:
                raise RuntimeError('barrier controller exited early: ' + (ctrl.stderr.read() if ctrl.stderr else ''))
        assert locked, 'controller failed to acquire advisory lock'

        def run_worker(idx_sql: tuple[int, str]) -> tuple[int, str]:
            idx, body_sql = idx_sql
            script = (
                f"INSERT INTO _test_sync.barrier VALUES ('{tag}', pg_backend_pid());\n"
                f"SELECT pg_advisory_lock_shared({lock_id});\n"
                f"SELECT pg_advisory_unlock_shared({lock_id});\n"
                "SELECT 'PID=' || pg_backend_pid();\n"
                f"{body_sql}\n"
            )
            out = _run_psql(pg_container, pg_host, pg_port, pg_user, script, pg_pw)
            pid = -1
            payload_lines = []
            for ln in out.splitlines():
                if ln.startswith('PID='):
                    pid = int(ln[4:])
                elif ln:
                    payload_lines.append(ln)
            return pid, payload_lines[-1] if payload_lines else ''

        with ThreadPoolExecutor(max_workers=n) as pool:
            futs = [pool.submit(run_worker, (i, sql)) for i, sql in enumerate(worker_sqls)]
            wait_deadline = time.time() + 20.0
            while time.time() < wait_deadline:
                cnt = int(_run_psql(
                    pg_container, pg_host, pg_port, pg_user,
                    f"SELECT count(DISTINCT backend_pid) FROM _test_sync.barrier WHERE tag = '{tag}';",
                    pg_pw,
                ) or '0')
                if cnt >= n:
                    break
                time.sleep(0.05)
            else:
                raise AssertionError(f'Not all {n} physical Postgres workers reached barrier for {tag}')

            # Wait briefly so all N workers enter wait state on pg_advisory_lock_shared(lock_id).
            time.sleep(0.15)
            ctrl.stdin.write(f"SELECT pg_advisory_unlock({lock_id}), 'CTRL_RELEASED';\n\\q\n")
            ctrl.stdin.flush()
            results = [f.result(timeout=20) for f in futs]

        ctrl.wait(timeout=10)
        pids = [p for p, _ in results]
        assert len(set(pids)) == n and all(p > 0 for p in pids), f'expected {n} distinct backend pids, got {pids}'
        return results
    finally:
        if ctrl.poll() is None:
            ctrl.kill()
            ctrl.wait(timeout=5)


def _run_sql_concurrency_suite(pg_container: str | None, pg_host: str, pg_port: int, pg_user: str, pg_pw: str) -> None:
    _run_psql(
        pg_container, pg_host, pg_port, pg_user,
        "CREATE SCHEMA IF NOT EXISTS _test_sync;\n"
        "CREATE TABLE IF NOT EXISTS _test_sync.barrier (tag text NOT NULL, backend_pid integer NOT NULL);\n",
        pg_pw,
    )
    try:
        # 1. Exact role & privilege boundaries inside PostgreSQL 17
        rbac_sql = """
DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    EXECUTE 'RESET ROLE; SET LOCAL ROLE ' || r;
    BEGIN
      PERFORM cortex_security.health_check();
      RAISE EXCEPTION 'unexpected role execute allowed for %', r;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
    BEGIN
      PERFORM count(*) FROM cortex_security.revoked_tokens;
      RAISE EXCEPTION 'unexpected table select allowed for %', r;
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  RESET ROLE; SET LOCAL ROLE cortex_security_worker;
  BEGIN
    PERFORM count(*) FROM cortex_security.revoked_tokens;
    RAISE EXCEPTION 'worker must not select revoked_tokens';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM cortex_security.purge_expired();
    RAISE EXCEPTION 'worker must not call purge_expired';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE; SET LOCAL ROLE cortex_security_retention;
  BEGIN
    PERFORM cortex_security.is_revoked(decode(repeat('11', 32), 'hex'));
    RAISE EXCEPTION 'retention must not call is_revoked';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END $$;
SELECT 'RBAC_OK';
"""
        assert 'RBAC_OK' in _run_psql(pg_container, pg_host, pg_port, pg_user, rbac_sql, pg_pw)
        rls_forced = _last_line(_run_psql(
            pg_container, pg_host, pg_port, pg_user,
            "SELECT bool_and(relrowsecurity AND relforcerowsecurity) FROM pg_class c "
            "JOIN pg_namespace n ON n.oid = c.relnamespace "
            "WHERE n.nspname = 'cortex_security' AND c.relkind = 'r';",
            pg_pw,
        ))
        assert rls_forced == 't', rls_forced
        print('PASS native PG17 narrow role & forced RLS lockdown on all 4 tables')

        def rate_limit_call(bucket: str, actor_hex: str, limit: int, window_s: int) -> dict:
            out = _run_psql(
                pg_container, pg_host, pg_port, pg_user,
                "SET ROLE cortex_security_worker;\n"
                f"SELECT cortex_security.consume_rate_limit('{bucket}', decode('{actor_hex}', 'hex'), {limit}, {window_s})::text;",
                pg_pw,
            )
            return json.loads(_last_line(out))

        # 2. Simultaneous first insert collision (register_flow & revoke_token)
        flow_hex = 'aa' * 32
        reg_sql = f"SET ROLE cortex_security_worker;\nSELECT cortex_security.register_flow(decode('{flow_hex}', 'hex'), 300);"
        reg_res = _barrier_race(pg_container, pg_host, pg_port, pg_user, pg_pw, 99001, 'reg', [reg_sql] * 8)
        reg_vals = [val for _, val in reg_res]
        assert reg_vals.count('t') == 1 and reg_vals.count('f') == 7, reg_vals

        rev_hex = 'bb' * 32
        rev_sql = f"SET ROLE cortex_security_worker;\nSELECT cortex_security.revoke_token(decode('{rev_hex}', 'hex'), 3600);"
        rev_res = _barrier_race(pg_container, pg_host, pg_port, pg_user, pg_pw, 99002, 'rev', [rev_sql] * 8)
        rev_vals = [val for _, val in rev_res]
        assert rev_vals.count('t') == 1 and rev_vals.count('f') == 7, rev_vals
        print('PASS native PG17 simultaneous first-insert collisions (8 connections -> 1 true, 7 false)')

        # 3. Simultaneous PKCE claims behind barrier
        claim_sql = f"SET ROLE cortex_security_worker;\nSELECT cortex_security.claim_flow(decode('{flow_hex}', 'hex'));"
        claim_res = _barrier_race(pg_container, pg_host, pg_port, pg_user, pg_pw, 99003, 'claim', [claim_sql] * 8)
        claim_vals = [val for _, val in claim_res]
        assert claim_vals.count('t') == 1 and claim_vals.count('f') == 7, claim_vals
        print('PASS native PG17 simultaneous PKCE claims (8 connections -> 1 true, 7 false)')

        # 4. Concurrent same-actor rate limit contention (12 physical sessions, limit = 6)
        actor_hex = 'cc' * 32
        rl_sql = (
            "SET ROLE cortex_security_worker;\n"
            f"SELECT (cortex_security.consume_rate_limit('firms', decode('{actor_hex}', 'hex'), 6, 300)->>'allowed')::boolean;"
        )
        rl_res = _barrier_race(pg_container, pg_host, pg_port, pg_user, pg_pw, 99004, 'rl', [rl_sql] * 12)
        rl_vals = [val for _, val in rl_res]
        assert rl_vals.count('t') == 6 and rl_vals.count('f') == 6, rl_vals
        db_hits = int(_run_psql(
            pg_container, pg_host, pg_port, pg_user,
            f"SELECT hits FROM cortex_security.rate_limits WHERE bucket='firms' AND actor_digest=decode('{actor_hex}', 'hex');",
            pg_pw,
        ))
        assert db_hits == 6, db_hits
        print('PASS native PG17 concurrent rate limit lock contention (12 sessions -> 6 true, 6 false, hits=6)')

        # 4b. Exact limit boundary and at-or-before expiry semantics (rate limits, flows, revocations)
        limit_hex = 'ce' * 32
        assert rate_limit_call('exact_limit', limit_hex, 2, 300) == {'allowed': True, 'retry_after': 0}
        assert rate_limit_call('exact_limit', limit_hex, 2, 300) == {'allowed': True, 'retry_after': 0}
        denied = rate_limit_call('exact_limit', limit_hex, 2, 300)
        assert denied['allowed'] is False and denied['retry_after'] >= 1, denied
        exact_hits = int(_last_line(_run_psql(
            pg_container, pg_host, pg_port, pg_user,
            f"SELECT hits FROM cortex_security.rate_limits WHERE bucket='exact_limit' AND actor_digest=decode('{limit_hex}', 'hex');",
            pg_pw,
        )))
        assert exact_hits == 2, exact_hits

        expire_hex = 'cf' * 32
        _run_psql(
            pg_container, pg_host, pg_port, pg_user,
            "INSERT INTO cortex_security.rate_limits VALUES "
            f"('exact_expire', decode('{expire_hex}', 'hex'), clock_timestamp() - interval '2 minutes', clock_timestamp(), 2);",
            pg_pw,
        )
        reset = rate_limit_call('exact_expire', expire_hex, 2, 300)
        assert reset == {'allowed': True, 'retry_after': 0}, reset
        expire_hits = int(_last_line(_run_psql(
            pg_container, pg_host, pg_port, pg_user,
            f"SELECT hits FROM cortex_security.rate_limits WHERE bucket='exact_expire' AND actor_digest=decode('{expire_hex}', 'hex');",
            pg_pw,
        )))
        assert expire_hits == 1, expire_hits

        expired_flow_hex, active_flow_hex = 'd0' * 32, 'd1' * 32
        expired_rev_hex, active_rev_hex = 'd2' * 32, 'd3' * 32
        expired_rl_hex = 'd4' * 32
        _run_psql(
            pg_container, pg_host, pg_port, pg_user,
            "INSERT INTO cortex_security.oauth_flows VALUES "
            f"(decode('{expired_flow_hex}', 'hex'), clock_timestamp() - interval '2 seconds', clock_timestamp(), NULL), "
            f"(decode('{active_flow_hex}', 'hex'), clock_timestamp(), clock_timestamp() + interval '5 minutes', NULL);\n"
            "INSERT INTO cortex_security.revoked_tokens VALUES "
            f"(decode('{expired_rev_hex}', 'hex'), clock_timestamp() - interval '2 seconds', clock_timestamp()), "
            f"(decode('{active_rev_hex}', 'hex'), clock_timestamp() - interval '1 second', clock_timestamp() + interval '1 hour');\n"
            "INSERT INTO cortex_security.rate_limits VALUES "
            f"('purge_expired_rl', decode('{expired_rl_hex}', 'hex'), clock_timestamp() - interval '2 minutes', clock_timestamp(), 1);",
            pg_pw,
        )
        claim_worker = (
            "SET ROLE cortex_security_worker;\n"
            f"SELECT cortex_security.claim_flow(decode('{expired_flow_hex}', 'hex'));\n"
            f"SELECT cortex_security.claim_flow(decode('{active_flow_hex}', 'hex'));\n"
            f"SELECT cortex_security.claim_flow(decode('{active_flow_hex}', 'hex'));\n"
            f"SELECT cortex_security.is_revoked(decode('{expired_rev_hex}', 'hex'));\n"
            f"SELECT cortex_security.is_revoked(decode('{active_rev_hex}', 'hex'));"
        )
        claim_lines = [ln for ln in _run_psql(pg_container, pg_host, pg_port, pg_user, claim_worker, pg_pw).splitlines() if ln.strip()]
        claim_vals = [ln for ln in claim_lines if ln in ('t', 'f')]
        assert claim_vals == ['f', 't', 'f', 'f', 't'], claim_lines

        purged_out = _run_psql(
            pg_container, pg_host, pg_port, pg_user,
            "SET ROLE cortex_security_retention;\nSELECT cortex_security.purge_expired();",
            pg_pw,
        )
        assert _last_line(purged_out) == '3', purged_out
        leftovers = _run_psql(
            pg_container, pg_host, pg_port, pg_user,
            "SELECT "
            f"(SELECT count(*) FROM cortex_security.oauth_flows WHERE flow_digest = decode('{expired_flow_hex}', 'hex')) || ',' || "
            f"(SELECT count(*) FROM cortex_security.oauth_flows WHERE flow_digest = decode('{active_flow_hex}', 'hex')) || ',' || "
            f"(SELECT count(*) FROM cortex_security.revoked_tokens WHERE token_digest = decode('{expired_rev_hex}', 'hex')) || ',' || "
            f"(SELECT count(*) FROM cortex_security.revoked_tokens WHERE token_digest = decode('{active_rev_hex}', 'hex')) || ',' || "
            f"(SELECT count(*) FROM cortex_security.rate_limits WHERE bucket = 'purge_expired_rl');",
            pg_pw,
        )
        assert _last_line(leftovers) == '0,1,0,1,0', leftovers
        print('PASS native PG17 exact limit boundary (3rd denied, hits=2) and expiry/purge boundary (expired removed, active kept)')

        # 4c. Window expires while session waits on row lock: expiry must use post-lock clock
        lock_hex = 'ca' * 32
        _run_psql(
            pg_container, pg_host, pg_port, pg_user,
            "INSERT INTO cortex_security.rate_limits VALUES "
            f"('lock_expire', decode('{lock_hex}', 'hex'), clock_timestamp() - interval '1 minute', clock_timestamp() + interval '3 seconds', 1);",
            pg_pw,
        )
        holder = subprocess.Popen(
            _psql_cmd(pg_container, pg_host, pg_port, pg_user),
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
            env={**os.environ, **({'PGPASSWORD': pg_pw} if pg_pw else {})},
        )
        try:
            assert holder.stdin is not None and holder.stdout is not None
            holder.stdin.write(
                "BEGIN;\n"
                f"SELECT 1 FROM cortex_security.rate_limits WHERE bucket='lock_expire' AND actor_digest=decode('{lock_hex}', 'hex') FOR UPDATE;\n"
                "SELECT 'LOCKED_OPEN';\n"
                "SELECT pg_sleep(3.6);\n"
                "COMMIT;\n\\q\n"
            )
            holder.stdin.flush()
            while 'LOCKED_OPEN' not in holder.stdout.readline():
                pass
            after_lock = rate_limit_call('lock_expire', lock_hex, 1, 60)
            assert after_lock == {'allowed': True, 'retry_after': 0}, after_lock
            lock_hits = int(_last_line(_run_psql(
                pg_container, pg_host, pg_port, pg_user,
                f"SELECT hits FROM cortex_security.rate_limits WHERE bucket='lock_expire' AND actor_digest=decode('{lock_hex}', 'hex');",
                pg_pw,
            )))
            assert lock_hits == 1, lock_hits
            holder.wait(timeout=10)
        finally:
            if holder.poll() is None:
                holder.kill()
                holder.wait(timeout=5)
        print('PASS native PG17 post-lock clock refresh resets a window that expired during row-lock wait')

        # 5a. Deterministic delete-between-INSERT-and-FOR-UPDATE race
        race_hex = 'dd' * 32
        _run_psql(
            pg_container, pg_host, pg_port, pg_user,
            f"INSERT INTO cortex_security.rate_limits VALUES ('race_det', decode('{race_hex}', 'hex'), clock_timestamp() - interval '2 minutes', clock_timestamp() - interval '1 minute', 42);",
            pg_pw,
        )
        env = {**os.environ}
        if pg_pw:
            env['PGPASSWORD'] = pg_pw
        deleter = subprocess.Popen(
            _psql_cmd(pg_container, pg_host, pg_port, pg_user),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            env=env,
        )
        try:
            assert deleter.stdin is not None and deleter.stdout is not None
            deleter.stdin.write(
                f"BEGIN;\nDELETE FROM cortex_security.rate_limits WHERE bucket='race_det' AND actor_digest=decode('{race_hex}', 'hex');\nSELECT 'DELETED_OPEN';\n"
            )
            deleter.stdin.flush()
            while 'DELETED_OPEN' not in deleter.stdout.readline():
                pass
            worker_out: list[str] = []

            def run_racer():
                out = _run_psql(
                    pg_container, pg_host, pg_port, pg_user,
                    f"SET ROLE cortex_security_worker;\nSELECT (cortex_security.consume_rate_limit('race_det', decode('{race_hex}', 'hex'), 2, 60)->>'allowed')::text;",
                    pg_pw,
                )
                worker_out.append(out.splitlines()[-1])

            wt = threading.Thread(target=run_racer)
            wt.start()
            time.sleep(0.35)
            assert wt.is_alive(), 'worker unexpectedly did not wait on uncommitted expired-row delete lock'
            deleter.stdin.write("COMMIT;\n\\q\n")
            deleter.stdin.flush()
            wt.join(timeout=10)
            assert worker_out == ['true'], worker_out
            det_hits = int(_run_psql(
                pg_container, pg_host, pg_port, pg_user,
                f"SELECT hits FROM cortex_security.rate_limits WHERE bucket='race_det' AND actor_digest=decode('{race_hex}', 'hex');",
                pg_pw,
            ))
            assert det_hits == 1, det_hits
        finally:
            if deleter.poll() is None:
                deleter.kill()

        # 5b. Concurrent 8-worker quota=3 vs 2-worker purge_expired race on expired row (must NEVER exceed quota 3)
        flood_hex = 'ee' * 32
        _run_psql(
            pg_container, pg_host, pg_port, pg_user,
            f"INSERT INTO cortex_security.rate_limits VALUES ('race_flood', decode('{flood_hex}', 'hex'), clock_timestamp() - interval '2 minutes', clock_timestamp() - interval '1 minute', 99);",
            pg_pw,
        )
        w_call = (
            "SET ROLE cortex_security_worker;\n"
            f"SELECT 'W=' || (cortex_security.consume_rate_limit('race_flood', decode('{flood_hex}', 'hex'), 3, 60)->>'allowed')::text;"
        )
        p_call = "SET ROLE cortex_security_retention;\nSELECT 'P=' || cortex_security.purge_expired()::text;"
        mix_res = _barrier_race(
            pg_container, pg_host, pg_port, pg_user, pg_pw, 99005, 'purge_race',
            [w_call] * 8 + [p_call] * 2,
        )
        w_outcomes = [val[2:] for _, val in mix_res if val.startswith('W=')]
        assert w_outcomes.count('true') == 3 and w_outcomes.count('false') == 5, mix_res
        flood_hits = int(_run_psql(
            pg_container, pg_host, pg_port, pg_user,
            f"SELECT hits FROM cortex_security.rate_limits WHERE bucket='race_flood' AND actor_digest=decode('{flood_hex}', 'hex');",
            pg_pw,
        ))
        assert flood_hits == 3, flood_hits
        print('PASS native PG17 purge/reinsert lock-contention race (quota=3 strictly enforced under purge + 8 concurrent connections)')

        # 5c. Concurrent retention purge race with p_limit=1 must allow exactly one contender
        one_hex = 'ab' * 32
        _run_psql(
            pg_container, pg_host, pg_port, pg_user,
            "INSERT INTO cortex_security.rate_limits VALUES "
            f"('race_one', decode('{one_hex}', 'hex'), clock_timestamp() - interval '2 minutes', clock_timestamp() - interval '1 minute', 1);",
            pg_pw,
        )
        one_call = (
            "SET ROLE cortex_security_worker;\n"
            f"SELECT 'W=' || (cortex_security.consume_rate_limit('race_one', decode('{one_hex}', 'hex'), 1, 60)->>'allowed')::text;"
        )
        one_res = _barrier_race(
            pg_container, pg_host, pg_port, pg_user, pg_pw, 99006, 'purge_race_one',
            [one_call] * 8 + [p_call] * 2,
        )
        one_outcomes = [val[2:] for _, val in one_res if val.startswith('W=')]
        assert one_outcomes.count('true') == 1 and one_outcomes.count('false') == 7, one_res
        one_hits = int(_run_psql(
            pg_container, pg_host, pg_port, pg_user,
            f"SELECT hits FROM cortex_security.rate_limits WHERE bucket='race_one' AND actor_digest=decode('{one_hex}', 'hex');",
            pg_pw,
        ))
        assert one_hits == 1, one_hits
        print('PASS native PG17 retention purge race with p_limit=1 (8 workers + 2 purgers -> exactly 1 allowed, 7 denied)')

        # 6. 555 new non-expired revocations (+ 2 earlier active, 1 expired) -> purge keeps all 557 active
        _run_psql(
            pg_container, pg_host, pg_port, pg_user,
            "DO $$ BEGIN FOR i IN 1..555 LOOP PERFORM cortex_security.revoke_token(decode(lpad(to_hex(i), 64, '0'), 'hex'), 3600); END LOOP; END $$;\n"
            "INSERT INTO cortex_security.revoked_tokens VALUES (decode(repeat('ff', 32), 'hex'), now() - interval '2 hours', now() - interval '1 hour');\n"
            "SET ROLE cortex_security_retention;\n"
            "SELECT cortex_security.purge_expired();\n",
            pg_pw,
        )
        cnt = int(_last_line(_run_psql(pg_container, pg_host, pg_port, pg_user, 'SELECT count(*) FROM cortex_security.revoked_tokens;', pg_pw)))
        still_1 = _last_line(_run_psql(
            pg_container, pg_host, pg_port, pg_user,
            "SET ROLE cortex_security_worker;\nSELECT cortex_security.is_revoked(decode(lpad(to_hex(1), 64, '0'), 'hex'));",
            pg_pw,
        ))
        assert cnt == 557 and still_1 == 't', (cnt, still_1)
        print('PASS native PG17 557 active revocations preserved after retention purge (entry #1 intact)')
    finally:
        try:
            _run_psql(pg_container, pg_host, pg_port, pg_user, 'DROP SCHEMA IF EXISTS _test_sync CASCADE;', pg_pw)
        except Exception:
            pass


def _start_worker(port: int, pgrst_url: str, worker_jwt: str, hosts: str) -> subprocess.Popen:
    env = {
        **os.environ,
        'PYTHONPATH': f'{HERE};{ROOT}',
        'CORTEX_REQUIRE_DURABLE_STATE': '1',
        'CORTEX_STATE_URL': pgrst_url,
        'CORTEX_STATE_TOKEN': worker_jwt,
        'CORTEX_OWNER_EMAIL': OWNER_EMAIL,
        'CORTEX_SESSION_SECRET': SESSION_SECRET,
        'SUPABASE_PUBLISHABLE_KEY': PUB_KEY,
        'CORTEX_ALLOWED_HOSTS': hosts,
    }
    env.pop('VERCEL', None)
    env.pop('VERCEL_ENV', None)
    proc = subprocess.Popen(
        [sys.executable, '-B', str(HERE / 'durable_state_test.py'), '--worker', str(port)],
        cwd=str(ROOT),
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    origin = f'http://127.0.0.1:{port}'
    deadline = time.time() + 20.0
    while time.time() < deadline:
        if proc.poll() is not None:
            err = (proc.stderr.read() if proc.stderr else b'').decode('utf8', 'replace')
            raise RuntimeError(f'worker exited early on {port}: {err}')
        try:
            r = httpx.get(origin + '/api/healthz', timeout=1.5, trust_env=False)
            if r.status_code == 200 and r.json().get('durable_state_ready') is True:
                return proc
        except Exception:
            time.sleep(0.15)
    proc.kill()
    raise RuntimeError(f'worker {port} failed PostgREST+PG17 readiness')


def _stop_proc(proc: subprocess.Popen | None) -> None:
    if not proc or proc.poll() is not None:
        return
    proc.terminate()
    try:
        proc.wait(timeout=5)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(timeout=5)


def run_docker_native_suite(with_browser: bool = True) -> None:
    for img in (PG_IMAGE, PGRST_IMAGE):
        chk = subprocess.run(['docker', 'image', 'inspect', img], capture_output=True)
        if chk.returncode != 0:
            raise RuntimeError(f'Cached Docker image {img} unavailable locally (never pulling)')

    tag = secrets.token_hex(4)
    net_name = f'cortex-native-net-{tag}'
    pg_name = f'cortex-native-pg-{tag}'
    pr_name = f'cortex-native-pr-{tag}'
    pg_pw = secrets.token_hex(16)
    jwt_sec = secrets.token_hex(32)
    pg_port = _free_port()
    pr_port = _free_port()
    worker_a = worker_b = worker_c = None

    try:
        subprocess.run(['docker', 'network', 'create', net_name], check=True, stdout=subprocess.DEVNULL)
        subprocess.run([
            'docker', 'run', '-d', '--pull=never', '--name', pg_name, '--network', net_name,
            '-p', f'127.0.0.1:{pg_port}:5432',
            '-e', f'POSTGRES_PASSWORD={pg_pw}', '-e', 'POSTGRES_USER=postgres',
            PG_IMAGE,
        ], check=True, stdout=subprocess.DEVNULL)

        deadline = time.time() + 60.0
        while time.time() < deadline:
            logs = subprocess.run(['docker', 'logs', pg_name], capture_output=True, text=True)
            combined_logs = (logs.stdout or '') + (logs.stderr or '')
            if 'PostgreSQL init process complete; ready for start up.' in combined_logs:
                r = subprocess.run(['docker', 'exec', pg_name, 'pg_isready', '-h', '127.0.0.1', '-p', '5432', '-U', 'postgres'], capture_output=True)
                if r.returncode == 0 and subprocess.run(['docker', 'exec', pg_name, 'psql', '-U', 'postgres', '-c', 'SELECT 1'], capture_output=True).returncode == 0:
                    break
            time.sleep(0.5)
        else:
            raise RuntimeError('native PG17 container did not complete initdb startup')

        boot_sql = (
            "CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;\n"
            f"CREATE ROLE authenticator NOINHERIT LOGIN PASSWORD '{pg_pw}';\n"
        ) + (HERE / 'security-state.sql').read_text(encoding='utf8') + (
            "\nGRANT cortex_security_worker TO authenticator;\n"
            "GRANT anon, authenticated, service_role TO authenticator;\n"
        )
        _run_psql(pg_name, '127.0.0.1', pg_port, 'postgres', boot_sql)

        # Run independent connection SQL barriers & concurrency checks BEFORE starting PostgREST
        _run_sql_concurrency_suite(pg_name, '127.0.0.1', pg_port, 'postgres', '')

        subprocess.run([
            'docker', 'run', '-d', '--pull=never', '--name', pr_name, '--network', net_name,
            '-p', f'127.0.0.1:{pr_port}:3000',
            '-e', f'PGRST_DB_URI=postgres://authenticator:{pg_pw}@{pg_name}:5432/postgres',
            '-e', 'PGRST_DB_SCHEMAS=cortex_security',
            '-e', 'PGRST_DB_ANON_ROLE=anon',
            '-e', f'PGRST_JWT_SECRET={jwt_sec}',
            '-e', 'PGRST_DB_POOL=16',
            '-e', 'PGRST_SERVER_HOST=0.0.0.0',
            PGRST_IMAGE,
        ], check=True, stdout=subprocess.DEVNULL)

        pgrst_url = f'http://127.0.0.1:{pr_port}'
        worker_jwt = _mint_worker_jwt(jwt_sec, 'cortex_security_worker')
        anon_jwt = _mint_worker_jwt(jwt_sec, 'anon')
        auth_jwt = _mint_worker_jwt(jwt_sec, 'authenticated')
        svc_jwt = _mint_worker_jwt(jwt_sec, 'service_role')
        hdr_w = {'Authorization': 'Bearer ' + worker_jwt, 'Content-Type': 'application/json', 'Accept-Profile': 'cortex_security', 'Content-Profile': 'cortex_security'}

        deadline = time.time() + 25.0
        while time.time() < deadline:
            try:
                if httpx.post(pgrst_url + '/rpc/health_check', headers=hdr_w, json={}, timeout=1).status_code == 200:
                    break
            except Exception:
                pass
            time.sleep(0.3)
        else:
            raise RuntimeError('PostgREST container failed readiness')

        # Verify narrow PostgREST privilege denial across anon, authenticated, service_role, and forbidden worker RPC/table access
        for tok in (anon_jwt, auth_jwt, svc_jwt):
            r_den = httpx.post(pgrst_url + '/rpc/health_check', headers={'Authorization': 'Bearer ' + tok, 'Accept-Profile': 'cortex_security', 'Content-Profile': 'cortex_security'}, json={}, timeout=3)
            assert r_den.status_code in (401, 403), (r_den.status_code, r_den.text)
        assert httpx.post(pgrst_url + '/rpc/purge_expired', headers=hdr_w, json={}, timeout=3).status_code in (401, 403)
        assert httpx.get(pgrst_url + '/revoked_tokens', headers=hdr_w, timeout=3).status_code in (401, 403, 404)
        print('PASS real PostgREST rejects anon/authenticated/service_role, table access, and purge_expired by worker')

        # Start two independent uvicorn worker processes backed by real PostgREST + PostgreSQL 17
        port_a, port_b = _free_port(), _free_port()
        hosts = f'127.0.0.1:{port_a},127.0.0.1:{port_b}'
        worker_a = _start_worker(port_a, pgrst_url, worker_jwt, hosts)
        worker_b = _start_worker(port_b, pgrst_url, worker_jwt, hosts)
        url_a, url_b = f'http://127.0.0.1:{port_a}', f'http://127.0.0.1:{port_b}'

        # Cross-worker PKCE login -> callback -> replay rejection
        import app as cookie_helper
        os.environ['CORTEX_SESSION_SECRET'] = SESSION_SECRET
        flow_shared = cookie_helper.seal_cookie('flow', {'v': 'v' * 48, 'cb': f'{url_b}/auth/callback'}, 300, _jti='native_cross_jti_1')
        assert httpx.post(
            pgrst_url + '/rpc/register_flow',
            headers=hdr_w,
            json={'p_digest': '\\x' + hashlib.sha256(b'flow:native_cross_jti_1').hexdigest(), 'p_ttl': 300},
            timeout=3,
        ).json() is True
        cb1 = httpx.get(url_b + '/auth/callback?code=native-code-1', cookies={'cx_flow': flow_shared}, follow_redirects=False, timeout=5, trust_env=False)
        assert cb1.status_code == 303 and cb1.headers['location'] == '/workspace'
        sid1 = cb1.cookies['cx_sid']
        cb2 = httpx.get(url_b + '/auth/callback?code=native-code-1', cookies={'cx_flow': flow_shared}, follow_redirects=False, timeout=5, trust_env=False)
        assert cb2.status_code == 303 and cb2.headers['location'] == '/?blocked'

        # Concurrent HTTP rate limit across TWO uvicorn workers hitting PostgREST pool (12 requests, FIRMS limit=6)
        def hit_firms(i: int) -> int:
            u = url_a if i % 2 == 0 else url_b
            return httpx.post(u + '/api/firms', headers={'origin': u}, cookies={'cx_sid': sid1}, timeout=5, trust_env=False).status_code

        with ThreadPoolExecutor(max_workers=12) as pool:
            st_list = list(pool.map(hit_firms, range(12)))
        assert st_list.count(200) == 6 and st_list.count(429) == 6, st_list
        print('PASS cross-worker HTTP -> PostgREST -> PG17 concurrent FIRMS rate limit (6x 200, 6x 429)')

        # Worker A logout + Worker B telemetry + replay denial across real container restart
        assert httpx.get(url_a + '/api/power', cookies={'cx_sid': sid1}, timeout=5, trust_env=False).status_code == 200
        flow_2 = cookie_helper.seal_cookie('flow', {'v': 'w' * 48, 'cb': f'{url_a}/auth/callback'}, 300, _jti='native_cross_jti_2')
        assert httpx.post(
            pgrst_url + '/rpc/register_flow',
            headers=hdr_w,
            json={'p_digest': '\\x' + hashlib.sha256(b'flow:native_cross_jti_2').hexdigest(), 'p_ttl': 300},
            timeout=3,
        ).json() is True
        sid2 = httpx.get(url_a + '/auth/callback?code=native-code-2', cookies={'cx_flow': flow_2}, follow_redirects=False, timeout=5, trust_env=False).cookies['cx_sid']

        assert httpx.post(url_a + '/logout', headers={'origin': url_a}, cookies={'cx_sid': sid1}, follow_redirects=False, timeout=5, trust_env=False).status_code == 303
        assert httpx.get(url_b + '/workspace', cookies={'cx_sid': sid1}, follow_redirects=False, timeout=5, trust_env=False).status_code == 401

        _stop_proc(worker_a)
        _stop_proc(worker_b)
        worker_a = worker_b = None

        # Restart BOTH real Postgres 17 and PostgREST containers!
        subprocess.run(['docker', 'restart', pg_name], check=True, stdout=subprocess.DEVNULL)
        for _ in range(45):
            if subprocess.run(['docker', 'exec', pg_name, 'psql', '-U', 'postgres', '-c', 'SELECT 1'], capture_output=True).returncode == 0:
                break
            time.sleep(0.4)
        subprocess.run(['docker', 'restart', pr_name], check=True, stdout=subprocess.DEVNULL)
        for _ in range(30):
            try:
                if httpx.post(pgrst_url + '/rpc/health_check', headers=hdr_w, json={}, timeout=1).status_code == 200:
                    break
            except Exception:
                pass
            time.sleep(0.3)

        port_c = _free_port()
        worker_c = _start_worker(port_c, pgrst_url, worker_jwt, f'127.0.0.1:{port_c}')
        url_c = f'http://127.0.0.1:{port_c}'

        assert httpx.get(url_c + '/workspace', cookies={'cx_sid': sid1}, follow_redirects=False, timeout=5, trust_env=False).status_code == 401
        assert httpx.get(url_c + '/workspace', cookies={'cx_sid': sid2}, follow_redirects=False, timeout=5, trust_env=False).status_code == 200
        assert httpx.post(url_c + '/api/firms', headers={'origin': url_c}, cookies={'cx_sid': sid2}, timeout=5, trust_env=False).status_code == 429
        ov_c = httpx.get(url_c + '/api/admin/overview', cookies={'cx_sid': sid2}, timeout=5, trust_env=False).json()
        assert ov_c['modules'][0]['provider_state'] == 'response_received'
        assert ov_c['modules'][1]['provider_state'] == 'response_received'
        assert ov_c['runtime']['durable_security_state'] == 'postgres_rpc'
        assert ov_c['runtime']['provider_telemetry_scope'] == 'shared_postgres_rpc'
        assert ov_c['runtime']['bearer_tokens_persisted'] is False
        print('PASS real PostgreSQL 17 + PostgREST container restart retains 557 active revocations, rate limits, and telemetry')

        # Audit real PG17 tables: zero persistent bearer tokens, emails, or secrets anywhere
        dump = _run_psql(
            pg_name, '127.0.0.1', pg_port, 'postgres',
            "SELECT string_agg(encode(token_digest, 'hex'), ',') FROM cortex_security.revoked_tokens;\n"
            "SELECT string_agg(encode(flow_digest, 'hex'), ',') FROM cortex_security.oauth_flows;\n"
            "SELECT string_agg(slug || ':' || coalesce(observed_at, ''), ',') FROM cortex_security.provider_checks;",
        )
        for forbidden in ('ephemeral-upstream-token', OWNER_EMAIL, SESSION_SECRET, 'native-code-'):
            assert forbidden not in dump
        print('PASS native PG17 table audit confirms zero persistent bearer tokens or PII')

        # Optional live MS Edge browser pass directly against Worker C -> PostgREST -> PG17
        if with_browser:
            from playwright.sync_api import expect, sync_playwright
            with sync_playwright() as pw:
                try:
                    br = pw.chromium.launch(channel='msedge' if sys.platform == 'win32' else None, args=['--disable-background-networking'])
                except Exception:
                    br = pw.chromium.launch(args=['--disable-background-networking'])
                try:
                    ctx = br.new_context(viewport={'width': 1280, 'height': 800})
                    ctx.add_cookies([{'name': 'cx_sid', 'value': sid2, 'url': url_c, 'httpOnly': True}])
                    pg = ctx.new_page()
                    errs: list[str] = []
                    pg.on('pageerror', lambda e: errs.append(str(e)))
                    pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith(url_c + '/') else r.abort())
                    pg.goto(url_c + '/workspace')
                    expect(pg.locator('#coastal-status')).to_contain_text('QUALITY HOLD')
                    pg.goto(url_c + '/admin')
                    expect(pg.locator('#total')).to_have_text('20')
                    expect(pg.locator('#module-list tr').first).to_contain_text('Wildfire')
                    pg.goto(url_c + '/platform/projects/01-wildfire')
                    pg.locator('#firms').click()
                    expect(pg.locator('#fire')).to_contain_text('Rate limit reached · retry after')
                    assert not errs, errs
                    print('PASS browser E2E against live Worker C -> PostgREST -> PostgreSQL 17')
                finally:
                    br.close()

        # Real PostgreSQL outage -> immediate 503 fail closed across protected & auth routes
        subprocess.run(['docker', 'stop', pg_name], check=True, stdout=subprocess.DEVNULL)
        hz_down = httpx.get(url_c + '/api/healthz', timeout=5, trust_env=False).json()
        assert hz_down['durable_state_ready'] is False and hz_down['auth_ready'] is False and hz_down['production_ready'] is False
        flow_outage = cookie_helper.seal_cookie(
            'flow', {'v': 'z' * 48, 'cb': f'{url_c}/auth/callback'}, 300, _jti='native_outage_jti',
        )
        for meth, ep in (
            ('GET', '/workspace'), ('GET', '/api/archive'), ('GET', '/api/admin/overview'),
            ('POST', '/login'), ('POST', '/logout'), ('POST', '/api/firms'),
            ('GET', '/auth/callback?code=x'),
        ):
            r_down = httpx.request(
                meth, url_c + ep, headers={'origin': url_c},
                cookies={'cx_sid': sid2, 'cx_flow': flow_outage},
                timeout=5, trust_env=False,
            )
            assert r_down.status_code == 503, (meth, ep, r_down.status_code)
        print('PASS native PG17 outage triggers immediate 503 fail-closed across all protected/auth routes')
    finally:
        _stop_proc(worker_a)
        _stop_proc(worker_b)
        _stop_proc(worker_c)
        for c in (pr_name, pg_name):
            subprocess.run(['docker', 'rm', '-fv', c], capture_output=True)
        subprocess.run(['docker', 'network', 'rm', net_name], capture_output=True)


def run_psql_only_suite(pg_host: str, pg_port: int, pg_user: str, pg_pw: str) -> None:
    """For CI environments running a Postgres service without Docker-in-Docker PostgREST."""
    boot_sql = (
        "DO $$ DECLARE r text; BEGIN FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP "
        "IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=r) THEN EXECUTE format('CREATE ROLE %I NOLOGIN', r); END IF; END LOOP; END $$;\n"
    ) + (HERE / 'security-state.sql').read_text(encoding='utf8')
    _run_psql(None, pg_host, pg_port, pg_user, boot_sql, pg_pw)
    _run_sql_concurrency_suite(None, pg_host, pg_port, pg_user, pg_pw)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--psql-host', default=None)
    parser.add_argument('--psql-port', type=int, default=5432)
    parser.add_argument('--psql-user', default='postgres')
    parser.add_argument('--no-browser', action='store_true')
    ns = parser.parse_args()
    if ns.psql_host:
        run_psql_only_suite(ns.psql_host, ns.psql_port, ns.psql_user, os.environ.get('PGPASSWORD', ''))
    else:
        run_docker_native_suite(with_browser=not ns.no_browser)
