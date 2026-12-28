// TEST-ONLY local disposable PostgreSQL (PGlite) RPC daemon for cortex_security.
// Persists PostgreSQL WAL/heap state in --data-dir and runs every RPC under role cortex_security_worker.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');

let pgPath = path.resolve(__dirname, '../../.git/pgtest/package/dist/index.cjs');
if (!fs.existsSync(pgPath)) {
  const dotGit = path.resolve(__dirname, '../../.git');
  if (fs.existsSync(dotGit) && fs.statSync(dotGit).isFile()) {
    const line = fs.readFileSync(dotGit, 'utf8').trim();
    if (line.startsWith('gitdir:')) {
      pgPath = path.resolve(path.dirname(dotGit), line.slice(7).trim(), '../../pgtest/package/dist/index.cjs');
    }
  }
}
const { PGlite } = fs.existsSync(pgPath) ? require(pgPath) : require('@electric-sql/pglite');

const args = process.argv.slice(2);
function arg(flag, fallback) {
  const i = args.indexOf(flag);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback;
}

const dataDir = arg('--data-dir', '');
const token = process.env.CORTEX_STATE_TOKEN || '';
if (!dataDir || token.length < 32) {
  console.error('Usage: pglite_state_bridge.mjs --data-dir <dir> with CORTEX_STATE_TOKEN (>=32 chars)');
  process.exit(2);
}

function decodeHexBytea(val) {
  if (typeof val !== 'string' || !/^\\x[0-9a-f]{64}$/.test(val)) {
    throw new Error('invalid_bytea_hex');
  }
  return Buffer.from(val.slice(2), 'hex');
}

function checkBearer(headerVal) {
  if (typeof headerVal !== 'string' || !headerVal.startsWith('Bearer ')) return false;
  const presented = headerVal.slice(7);
  const a = Buffer.from(presented, 'utf8');
  const b = Buffer.from(token, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

(async () => {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new PGlite(dataDir);
  const exists = await db.query("select to_regnamespace('cortex_security') is not null as ok");
  if (!exists.rows[0]?.ok) {
    await db.exec(`do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if not exists(select 1 from pg_roles where rolname = r) then
      execute format('create role %I', r);
    end if;
  end loop;
end $$;`);
    const sql = fs.readFileSync(path.join(__dirname, 'security-state.sql'), 'utf8');
    await db.exec(sql);
  }

  let queue = Promise.resolve();
  function inWorkerTx(fn) {
    const run = queue.then(async () => {
      await db.exec('begin; set local role cortex_security_worker;');
      try {
        const out = await fn();
        await db.exec('commit;');
        return out;
      } catch (err) {
        await db.exec('rollback;').catch(() => {});
        throw err;
      }
    });
    queue = run.catch(() => {});
    return run;
  }

  const server = http.createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    try {
      if (req.method !== 'POST') return send(405, { error: 'method_not_allowed' });
      if (!checkBearer(req.headers.authorization || '')) return send(401, { error: 'unauthorized' });

      const chunks = [];
      let total = 0;
      for await (const chunk of req) {
        total += chunk.length;
        if (total > 16384) return send(413, { error: 'payload_too_large' });
        chunks.push(chunk);
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      const body = raw ? JSON.parse(raw) : {};
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return send(400, { error: 'invalid_json' });
      }

      const fn = req.url;
      let result;
      if (fn === '/rpc/health_check') {
        result = await inWorkerTx(async () => {
          const r = await db.query('select cortex_security.health_check() as ok');
          return Boolean(r.rows[0]?.ok);
        });
      } else if (fn === '/rpc/register_flow') {
        result = await inWorkerTx(async () => {
          const r = await db.query('select cortex_security.register_flow($1::bytea, $2::integer) as ok', [
            decodeHexBytea(body.p_digest),
            Number(body.p_ttl),
          ]);
          return Boolean(r.rows[0]?.ok);
        });
      } else if (fn === '/rpc/claim_flow') {
        result = await inWorkerTx(async () => {
          const r = await db.query('select cortex_security.claim_flow($1::bytea) as ok', [
            decodeHexBytea(body.p_digest),
          ]);
          return Boolean(r.rows[0]?.ok);
        });
      } else if (fn === '/rpc/revoke_token') {
        result = await inWorkerTx(async () => {
          const r = await db.query('select cortex_security.revoke_token($1::bytea, $2::integer) as ok', [
            decodeHexBytea(body.p_digest),
            Number(body.p_ttl),
          ]);
          return Boolean(r.rows[0]?.ok);
        });
      } else if (fn === '/rpc/is_revoked') {
        result = await inWorkerTx(async () => {
          const r = await db.query('select cortex_security.is_revoked($1::bytea) as ok', [
            decodeHexBytea(body.p_digest),
          ]);
          return Boolean(r.rows[0]?.ok);
        });
      } else if (fn === '/rpc/consume_rate_limit') {
        result = await inWorkerTx(async () => {
          const r = await db.query(
            'select cortex_security.consume_rate_limit($1::text, $2::bytea, $3::integer, $4::integer) as res',
            [String(body.p_bucket || ''), decodeHexBytea(body.p_actor_digest), Number(body.p_limit), Number(body.p_window_s)]
          );
          return r.rows[0]?.res;
        });
      } else if (fn === '/rpc/upsert_provider_check') {
        result = await inWorkerTx(async () => {
          const r = await db.query(
            'select cortex_security.upsert_provider_check($1::text, $2::text, $3::text, $4::timestamptz) as ok',
            [
              String(body.p_slug || ''),
              String(body.p_state || ''),
              body.p_observed_at == null ? null : String(body.p_observed_at),
              body.p_retrieved_at == null ? null : String(body.p_retrieved_at),
            ]
          );
          return Boolean(r.rows[0]?.ok);
        });
      } else if (fn === '/rpc/get_provider_checks') {
        result = await inWorkerTx(async () => {
          const r = await db.query('select slug, state, checked_at, observed_at, retrieved_at from cortex_security.get_provider_checks()');
          return r.rows.map((row) => ({
            slug: row.slug,
            state: row.state,
            checked_at: row.checked_at instanceof Date ? row.checked_at.toISOString() : String(row.checked_at),
            observed_at: row.observed_at ?? null,
            retrieved_at: row.retrieved_at instanceof Date ? row.retrieved_at.toISOString() : row.retrieved_at ?? null,
          }));
        });
      } else {
        return send(404, { error: 'unknown_rpc' });
      }
      return send(200, result);
    } catch (err) {
      return send(400, { error: 'rpc_error' });
    }
  });

  server.listen(0, '127.0.0.1', () => {
    const addr = server.address();
    console.log(JSON.stringify({ ready: true, url: `http://127.0.0.1:${addr.port}` }));
  });

  async function shutdown() {
    server.close();
    await queue.catch(() => {});
    await db.close().catch(() => {});
    process.exit(0);
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
