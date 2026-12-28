from __future__ import annotations

import base64
import hashlib
import hmac
import json
import math
import os
import re
import secrets
import sys
import time
import zlib
from pathlib import Path
from threading import Lock
from urllib.parse import urlencode, urlsplit

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response
from starlette.concurrency import run_in_threadpool

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
if str(HERE) not in sys.path:
    sys.path.insert(0, str(HERE))

try:
    from . import durable_state
    from .shell_bridge import base, bundle_status, dispatch, sidebar, slugs as SHELL_SLUGS
    from .sources import (
        ARCHIVE_SPECS,
        CADENCES,
        PROJECT as DEFAULT_PROJECT,
        TERRAIN_FILE,
        RateLimitError,
        archive,
        check_rate_limit,
        fires,
        get,
        imagery_live,
        live_module,
        stamp,
        status_rows,
        terrain_grid,
        weather,
    )
except ImportError:
    import durable_state
    from shell_bridge import base, bundle_status, dispatch, sidebar, slugs as SHELL_SLUGS
    from sources import (
        ARCHIVE_SPECS,
        CADENCES,
        PROJECT as DEFAULT_PROJECT,
        TERRAIN_FILE,
        RateLimitError,
        archive,
        check_rate_limit,
        fires,
        get,
        imagery_live,
        live_module,
        stamp,
        status_rows,
        terrain_grid,
        weather,
    )

SOURCE_SLUGS = (
    '01-wildfire', '02-agriculture', '03-flood', '04-coastal', '05-urban-heat',
    '06-air-quality', '08-water', '09-landslide', '13-glacier', '15-dust',
    '16-ocean', '17-solar', '20-urban-growth',
)

ORIGIN = 'http://127.0.0.1:8045'
CALLBACK = ORIGIN + '/auth/callback'

_EPHEMERAL_SECRET = secrets.token_bytes(32)
_LOCK = Lock()
_REVOKED_JTIS: dict[str, float] = {}
_USED_FLOWS: dict[str, float] = {}
_MAX_LOCAL_POOL = 50000
DurableStateError = durable_state.DurableStateError

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
CSP = (
    "default-src 'none'; script-src 'self'; connect-src 'self'; "
    "style-src 'self' 'unsafe-inline'; img-src 'self' data:; "
    "frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
)


def is_hosted() -> bool:
    return bool(os.environ.get('VERCEL') or os.environ.get('VERCEL_ENV') or os.environ.get('CORTEX_HOSTED') == '1')


def owner_email() -> str:
    raw = os.environ.get('CORTEX_OWNER_EMAIL', '')
    cleaned = (raw or '').strip().casefold()
    if not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', cleaned):
        return ''
    return cleaned


def supabase_url() -> str:
    raw = (os.environ.get('SUPABASE_URL', DEFAULT_PROJECT) or '').strip()
    if 'SUPABASE_URL' in os.environ and not os.environ['SUPABASE_URL'].strip():
        raise ValueError('SUPABASE_URL must not be empty')
    if any(ch in raw for ch in ('*', '\\', ' ', '\t', '\r', '\n')):
        raise ValueError('SUPABASE_URL must be a valid https:// origin')
    try:
        parsed = urlsplit(raw)
        port = parsed.port
    except ValueError as exc:
        raise ValueError('SUPABASE_URL must be a valid https:// origin') from exc
    host = parsed.hostname or ''
    if (
        parsed.scheme != 'https'
        or not host
        or '@' in parsed.netloc
        or parsed.username is not None
        or parsed.password is not None
        or parsed.path not in ('', '/')
        or parsed.query
        or parsed.fragment
        or (port is not None and not (1 <= port <= 65535))
    ):
        raise ValueError('SUPABASE_URL must be a valid https:// origin')
    return f'https://{parsed.netloc.lower()}'


def _safe_supabase_url() -> str | None:
    try:
        return supabase_url()
    except ValueError:
        return None


def publishable_key() -> str:
    key = (os.environ.get('SUPABASE_PUBLISHABLE_KEY') or os.environ.get('NEXT_PUBLIC_SUPABASE_ANON_KEY') or '').strip()
    if not key and not is_hosted():
        local_key = ROOT / '.git/public-client.txt'
        if local_key.is_file():
            key = local_key.read_text(encoding='utf8').strip()
    return key if key.startswith('sb_publishable_') else ''


def _head() -> dict[str, str]:
    key = publishable_key()
    if not key:
        raise RuntimeError('missing_supabase_publishable_key')
    return {'apikey': key}


def session_secret() -> bytes | None:
    raw = (os.environ.get('CORTEX_SESSION_SECRET') or os.environ.get('SESSION_SECRET') or '').strip()
    if raw:
        if is_hosted() and len(raw) < 32:
            return None
        return hashlib.sha256(raw.encode('utf8')).digest()
    if is_hosted():
        return None
    return _EPHEMERAL_SECRET


def _normalize_host(raw: str) -> str | None:
    text = (raw or '').strip().lower()
    if not text or any(ch in text for ch in ('*', '\\', ' ', '\t', '\r', '\n')):
        return None
    if '://' in text:
        try:
            parsed = urlsplit(text)
            port = parsed.port
        except ValueError:
            return None
        if (
            parsed.scheme not in ('http', 'https')
            or '@' in parsed.netloc
            or parsed.username is not None
            or parsed.password is not None
            or parsed.path not in ('', '/')
            or parsed.query
            or parsed.fragment
            or not parsed.netloc
            or (port is not None and not (1 <= port <= 65535))
        ):
            return None
        text = parsed.netloc.lower()
    elif any(ch in text for ch in ('/', '@', '?', '#')):
        return None
    if not re.fullmatch(r'(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?::\d{1,5})?', text):
        return None
    if ':' in text:
        port = int(text.rsplit(':', 1)[1])
        if not 1 <= port <= 65535:
            return None
    return text


def _collect_hosts() -> tuple[set[str], bool]:
    hosts: set[str] = set()
    invalid = False
    if not is_hosted():
        origin_host = _normalize_host(ORIGIN)
        if origin_host:
            hosts.add(origin_host)
    for var in ('CORTEX_ORIGIN', 'APP_ORIGIN', 'VERCEL_URL', 'VERCEL_BRANCH_URL', 'VERCEL_PROJECT_PRODUCTION_URL'):
        val = (os.environ.get(var) or '').strip()
        if not val:
            continue
        cleaned = _normalize_host(val)
        if cleaned:
            hosts.add(cleaned)
        else:
            invalid = True
    extra = os.environ.get('CORTEX_ALLOWED_HOSTS', '')
    for item in extra.split(','):
        token = item.strip()
        if not token:
            continue
        cleaned = _normalize_host(token)
        if cleaned:
            hosts.add(cleaned)
        else:
            invalid = True
    return hosts, invalid


def allowed_hosts() -> set[str]:
    hosts, _ = _collect_hosts()
    return hosts


def hosted_missing() -> list[str]:
    missing: list[str] = []
    if _safe_supabase_url() is None:
        missing.append('SUPABASE_URL')
    if not publishable_key():
        missing.append('SUPABASE_PUBLISHABLE_KEY')
    if session_secret() is None:
        missing.append('CORTEX_SESSION_SECRET')
    if not owner_email():
        missing.append('CORTEX_OWNER_EMAIL')
    hosts, invalid_hosts = _collect_hosts()
    if invalid_hosts or (is_hosted() and not hosts):
        missing.append('CORTEX_ALLOWED_HOSTS')
    missing.extend(durable_state.durable_missing())
    return missing


def request_origin(req: Request) -> tuple[str | None, str | None]:
    host = _normalize_host(req.headers.get('host') or '')
    if not host:
        return None, None
    allowed = allowed_hosts()
    if host not in allowed:
        return None, None
    fwd = (req.headers.get('x-forwarded-proto') or '').split(',')[0].strip().lower()
    if fwd and fwd not in ('http', 'https'):
        return None, None
    scheme = 'https' if (is_hosted() or fwd == 'https') else 'http'
    origin = f'{scheme}://{host}'
    if is_hosted() and not origin.startswith('https://'):
        return None, None
    return origin, origin + '/auth/callback'


def _kdf(secret: bytes) -> tuple[bytes, bytes]:
    k_enc = hmac.new(secret, b'cortex-cookie-enc-v1', hashlib.sha256).digest()
    k_mac = hmac.new(secret, b'cortex-cookie-mac-v1', hashlib.sha256).digest()
    return k_enc, k_mac


def _keystream(k_enc: bytes, nonce: bytes, length: int) -> bytes:
    out = bytearray()
    counter = 0
    while len(out) < length:
        out.extend(hmac.new(k_enc, nonce + counter.to_bytes(4, 'big'), hashlib.sha256).digest())
        counter += 1
    return bytes(out[:length])


def _prune(pool: dict[str, float], now: float) -> None:
    """Purge only genuinely expired entries; never evict active non-expired revocations."""
    for k in list(pool):
        if pool[k] <= now:
            pool.pop(k, None)


def seal_cookie(kind: str, payload: dict, ttl: int, *, _jti: str | None = None) -> str:
    if isinstance(ttl, bool) or not isinstance(ttl, int) or ttl < 1 or ttl > 86400:
        raise ValueError('invalid_ttl')
    secret = session_secret()
    if secret is None:
        raise RuntimeError('missing_session_secret')
    now = time.time()
    doc = {**payload, 'exp': int(math.ceil(now)) + ttl, 'jti': _jti or secrets.token_urlsafe(12)}
    pt = zlib.compress(json.dumps(doc, separators=(',', ':')).encode('utf8'), 6)
    nonce = secrets.token_bytes(16)
    k_enc, k_mac = _kdf(secret)
    stream = _keystream(k_enc, nonce, len(pt))
    ct = bytes(a ^ b for a, b in zip(pt, stream))
    aad = b'v1|' + kind.encode('ascii') + b'|'
    tag = hmac.new(k_mac, aad + nonce + ct, hashlib.sha256).digest()
    return base64.urlsafe_b64encode(b'\x01' + nonce + tag + ct).decode('ascii').rstrip('=')


def unseal_cookie(kind: str, token: str | None) -> dict | None:
    if not token or not isinstance(token, str) or len(token) > 3600:
        return None
    secret = session_secret()
    if secret is None:
        return None
    try:
        padded = token + '=' * (-len(token) % 4)
        raw = base64.urlsafe_b64decode(padded.encode('ascii'))
    except Exception:
        return None
    if len(raw) < 50 or raw[0] != 1:
        return None
    nonce, tag, ct = raw[1:17], raw[17:49], raw[49:]
    k_enc, k_mac = _kdf(secret)
    aad = b'v1|' + kind.encode('ascii') + b'|'
    expected = hmac.new(k_mac, aad + nonce + ct, hashlib.sha256).digest()
    if not hmac.compare_digest(tag, expected):
        return None
    stream = _keystream(k_enc, nonce, len(ct))
    pt = bytes(a ^ b for a, b in zip(ct, stream))
    try:
        dec = zlib.decompressobj()
        raw_json = dec.decompress(pt, 16384)
        if not dec.eof:
            return None
        doc = json.loads(raw_json.decode('utf8'))
    except Exception:
        return None
    if not isinstance(doc, dict):
        return None
    now = time.time()
    exp = doc.get('exp')
    jti = doc.get('jti')
    if not isinstance(exp, (int, float)) or exp <= now or not isinstance(jti, str):
        return None
    if durable_state.active():
        if kind == 'sid' and durable_state.is_revoked(jti):
            return None
        return doc
    with _LOCK:
        _prune(_REVOKED_JTIS, now)
        if jti in _REVOKED_JTIS:
            return None
        if kind == 'flow':
            _prune(_USED_FLOWS, now)
            if jti in _USED_FLOWS:
                return None
    return doc


def revoke_cookie(kind: str, token: str | None) -> None:
    doc = unseal_cookie(kind, token)
    if not doc:
        return
    if durable_state.active():
        ttl = max(1, min(86400, int(math.ceil(float(doc['exp']) - time.time()))))
        durable_state.revoke_token(doc['jti'], ttl)
        return
    with _LOCK:
        _prune(_REVOKED_JTIS, time.time())
        if doc['jti'] not in _REVOKED_JTIS and len(_REVOKED_JTIS) >= _MAX_LOCAL_POOL:
            raise RuntimeError('local_revocation_pool_full')
        _REVOKED_JTIS[doc['jti']] = float(doc['exp'])


def mint_session_cookie(uid: str, headers: dict[str, str], ttl: int = 180) -> str:
    bearer = headers.get('Authorization', '')
    return seal_cookie('sid', {'u': uid, 'b': bearer}, ttl)


def _session_headers(doc: dict) -> dict[str, str]:
    bearer = doc.get('b')
    if not bearer:
        return {}
    return {**_head(), 'Authorization': bearer}


def google() -> bool | None:
    try:
        return get(supabase_url() + '/auth/v1/settings', headers=_head())['external']['google'] is True
    except Exception:
        return None


def _set_auth_cookie(resp: Response, name: str, value: str, max_age: int, req_origin: str) -> Response:
    resp.set_cookie(
        name, value, max_age=max_age, httponly=True,
        samesite='lax', secure=req_origin.startswith('https://'), path='/',
    )
    return resp


def _del_auth_cookie(resp: Response, name: str, req_origin: str) -> Response:
    resp.delete_cookie(name, path='/', httponly=True, samesite='lax', secure=req_origin.startswith('https://'))
    return resp


def sign_in(req_origin: str, callback_url: str) -> Response:
    if google() is not True:
        return RedirectResponse('/?blocked', 303)
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip('=')
    url = supabase_url() + '/auth/v1/authorize?' + urlencode(dict(
        provider='google',
        redirect_to=callback_url,
        code_challenge=challenge,
        code_challenge_method='s256',
        prompt='select_account',
    ))
    flow_jti = secrets.token_urlsafe(12)
    if durable_state.active() and not durable_state.register_flow(flow_jti, 300):
        return RedirectResponse('/?blocked', 303)
    token = seal_cookie('flow', {'v': verifier, 'cb': callback_url}, 300, _jti=flow_jti)
    return _set_auth_cookie(RedirectResponse(url, 303), 'cx_flow', token, 300, req_origin)


def identity(headers: dict[str, str]) -> str:
    expected = owner_email()
    if not expected:
        raise ValueError('unauthorized_identity')
    u = get(supabase_url() + '/auth/v1/user', headers=headers)
    email = (u.get('email') or '').casefold()
    provider = (u.get('app_metadata') or {}).get('provider')
    if not (
        u.get('id')
        and u.get('is_anonymous') is False
        and u.get('email_confirmed_at')
        and email == expected
        and provider == 'google'
    ):
        raise ValueError('unauthorized_identity')
    return u['id']


def callback(req: Request, req_origin: str, callback_url: str) -> Response:
    flow_tok = req.cookies.get('cx_flow')
    flow = unseal_cookie('flow', flow_tok)
    code = req.query_params.get('code') or ''
    if (
        not flow
        or flow.get('cb') != callback_url
        or not isinstance(flow.get('v'), str)
        or len(flow['v']) < 32
        or list(req.query_params.keys()) != ['code']
        or len(req.query_params.getlist('code')) != 1
        or not code
        or len(code) > 512
    ):
        return _del_auth_cookie(RedirectResponse('/?blocked', 303), 'cx_flow', req_origin)

    if durable_state.active():
        if not durable_state.claim_flow(flow['jti']):
            return _del_auth_cookie(RedirectResponse('/?blocked', 303), 'cx_flow', req_origin)
    else:
        with _LOCK:
            _prune(_USED_FLOWS, time.time())
            _prune(_REVOKED_JTIS, time.time())
            if flow['jti'] in _USED_FLOWS or flow['jti'] in _REVOKED_JTIS or len(_USED_FLOWS) >= _MAX_LOCAL_POOL:
                return _del_auth_cookie(RedirectResponse('/?blocked', 303), 'cx_flow', req_origin)
            _USED_FLOWS[flow['jti']] = float(flow['exp'])

    res = httpx.post(
        supabase_url() + '/auth/v1/token?grant_type=pkce',
        headers=_head(),
        timeout=12,
        trust_env=False,
        json=dict(auth_code=code, code_verifier=flow['v']),
    )
    res.raise_for_status()
    data = res.json()
    if not isinstance(data, dict) or not isinstance(data.get('access_token'), str) or not data['access_token']:
        raise ValueError('invalid_token_payload')
    headers = {**_head(), 'Authorization': 'Bearer ' + data['access_token']}
    uid = identity(headers)
    expires_in = data.get('expires_in')
    if isinstance(expires_in, bool) or not isinstance(expires_in, (int, float)) or not math.isfinite(expires_in):
        raise ValueError('invalid_expires_in')
    ttl = min(3600, int(expires_in) - 30)
    if ttl <= 0:
        raise ValueError('short_ttl')
    sid_tok = mint_session_cookie(uid, headers, ttl)
    r = _set_auth_cookie(RedirectResponse('/workspace', 303), 'cx_sid', sid_tok, ttl, req_origin)
    return _del_auth_cookie(r, 'cx_flow', req_origin)


def login(req: Request, req_origin: str, callback_url: str) -> HTMLResponse:
    enabled = google()
    if req.url.query == 'blocked':
        state = 'Sign-in blocked: unauthorized account, invalid flow, or expired session.'
    else:
        state = {
            True: 'Google sign-in available',
            False: 'Google provider disabled in Supabase',
            None: 'Auth settings unavailable',
        }[enabled]
    preview_note = (
        '<p><a href="http://127.0.0.1:8044/platform/projects">Separate offline preview · Synthetic data</a></p>'
        if req_origin == 'http://127.0.0.1:8045'
        else '<p><small>Hosted protected origin · All 20 navigation routes and live APIs enforce Google session auth.</small></p>'
    )
    html_text = (
        (HERE / 'login.html')
        .read_text(encoding='utf8')
        .replace('AUTH_STATUS', state)
        .replace('BUTTON_STATE', '' if enabled else 'disabled')
        .replace('AUTH_CALLBACK', callback_url)
        .replace('PREVIEW_LINK', preview_note)
    )
    return HTMLResponse(html_text)


def _health_probe(headers: dict[str, str], uid: str, *, verify_identity: bool = True) -> dict:
    if verify_identity and identity(headers) != uid:
        raise ValueError('identity_mismatch')
    state = 'Table unavailable or access denied'
    r = httpx.head(
        supabase_url() + '/rest/v1/cortex_source_status?select=source&limit=1',
        headers=headers,
        timeout=10,
        trust_env=False,
    )
    extra: dict = {}
    if r.is_success:
        state = 'Metadata table readable under current session'
        try:
            meta = status_rows(headers)
            extra = {'rows': meta['rows'], 'counts': meta['counts'], 'total': meta['total'], 'complete': meta['complete'], 'missing_project_ids': meta['missing_project_ids']}
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code == 401:
                raise ValueError('session_expired')
        except Exception:
            pass
    elif r.status_code == 404:
        state = 'Metadata table missing or hidden'
    elif r.status_code == 401:
        raise ValueError('session_expired')
    return {'auth': 'Verified Google session', 'database': state, 'status': r.status_code, 'checked': stamp(), **extra}


def health(headers: dict[str, str], uid: str) -> dict:
    return _health_probe(headers, uid, verify_identity=True)


_DEFAULT_HEALTH = health


def _record_provider(slug: str, card: dict) -> None:
    try:
        from .operations_status import record_provider_outcome
    except ImportError:
        from operations_status import record_provider_outcome
    record_provider_outcome(slug, card)
def _rate_guard(bucket: str, uid: str, limit: int, window_s: int) -> JSONResponse | None:
    try:
        check_rate_limit(bucket, uid, limit, window_s)
        return None
    except RateLimitError as exc:
        return JSONResponse({'error': 'rate_limited', 'retry_after': exc.retry_after}, 429, headers={'Retry-After': str(exc.retry_after)})


def quality_controlled_card(item: dict) -> dict:
    """Withhold the NOAA station's 2024 Jan–July numeric values in all user surfaces."""
    if item.get('slug') != '04-coastal':
        return item
    rows=item.get('rows',[])
    if not isinstance(rows,list):
        raise ValueError('invalid_coastal_rows')
    if any(isinstance(row,(list,tuple)) and row and isinstance(row[0],str) and
           '2024-01' <= row[0][:7] <= '2024-07' for row in rows):
        safe={k:v for k,v in item.items() if k not in ('rows','context','details')}
        safe.update(mode='quality_hold',provenance='quality_hold',rows=[],record_count=len(rows),
                    fresh_until=None,db_backed=False,cache_hit=False,
                    caveat='NOAA station 9414290 quality advisory: January–July 2024 observations excluded. No analysis, tide prediction or inundation claim.',
                    url='https://tidesandcurrents.noaa.gov/stationhome.html?id=9414290')
        return safe
    return item


def quality_controlled_archive() -> dict:
    doc=archive()
    items={k:quality_controlled_card(v) for k,v in doc['items'].items()}
    catalog=[{**entry,'mode':'quality_hold','note':'NOAA January–July 2024 station advisory; historic records excluded.'} if entry['slug']=='04-coastal' else entry for entry in doc['catalog']]
    return {**doc,'items':items,'catalog':catalog}


def render(req: Request, path: str, user: tuple[str, dict[str, str]]) -> Response:
    uid, headers = user
    if path == '/mission':
        if req.url.query:
            return Response(status_code=400)
        page = (ROOT / 'shared/mission-review/index.html').read_text(encoding='utf8')
        page = page.replace('/asset/', '/mission-assets/').replace('<body>', '<body data-protected="true">')
        page = page.replace('LOCAL REVIEW<br><span>Private preview · no live DB session</span>', 'PROTECTED WORKSPACE<br><span>Owner session · provider data is disclosed by status</span>')
        page = page.replace('LOCAL / ARCHIVE REVIEW', 'PROTECTED / SOURCE WORKSPACE')
        page = page.replace('Local archive review · no auth bypass, no live database, no forecast claims. Source attribution shown per module. <a href="http://127.0.0.1:8044/platform/projects" target="_blank" rel="noopener noreferrer">Original fixture test workspace ↗</a>', 'Protected source workspace · source attribution and factual limitations are shown per module. <a href="/workspace">Original source workspace ↗</a> · <a href="/admin">Admin operations ↗</a>')
        page = page.replace('</head>', '<script src="/guard.js" defer></script></head>')
        page = page.replace('<div class="tag"><i></i>PROTECTED / SOURCE WORKSPACE</div>', '<div class="top-controls"><div class="tag"><i></i>PROTECTED / SOURCE WORKSPACE</div><a class="toplink" href="/admin">Admin operations</a><form class="inline" method="post" action="/logout"><button>Sign out</button></form></div>')
        mission_csp=("default-src 'none'; script-src 'self'; worker-src 'self' blob:; "
                     "connect-src 'self' https://tiles.openfreemap.org https://tiles.mapterhorn.com; "
                     "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://tiles.openfreemap.org https://tiles.mapterhorn.com; "
                     "font-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
        return HTMLResponse(page, headers={'Content-Security-Policy':mission_csp})
    if path.startswith('/mission-assets/'):
        name=path[len('/mission-assets/'):]
        ui=ROOT/'shared/mission-review'
        vendor=HERE/'mission_vendor'
        assets={
            'app.js':ui/'app.js','style.css':ui/'style.css','viewer3d.js':HERE/'viewer3d.js',
            'maplibre-gl.mjs':vendor/'maplibre-gl.mjs','maplibre-gl-shared.mjs':vendor/'maplibre-gl-shared.mjs',
            'maplibre-gl-worker.mjs':vendor/'maplibre-gl-worker.mjs','maplibre-gl.css':vendor/'maplibre-gl.css',
        }
        if req.url.query or name not in assets: return Response(status_code=404)
        media='text/css' if name.endswith('.css') else 'text/javascript'
        return Response(assets[name].read_bytes(), media_type=media, headers={'Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self' https://tiles.openfreemap.org https://tiles.mapterhorn.com; frame-ancestors 'none'; base-uri 'none'"})
    if path == '/admin':
        if req.url.query: return Response(status_code=400)
        # The existing session is exclusively minted after confirmed owner Google identity.
        return HTMLResponse((HERE/'admin.html').read_text(encoding='utf8').replace('</head>', '<script src="/guard.js" defer></script></head>'))
    if path.startswith('/admin-assets/'):
        name=path[len('/admin-assets/'):]
        if req.url.query or name not in ('admin.js','admin.css'):return Response(status_code=404)
        return Response((HERE/name).read_bytes(),media_type='text/css' if name.endswith('.css') else 'text/javascript')
    if path == '/api/admin/overview':
        limited=_rate_guard('admin_overview',uid,15,60)
        if limited:return limited
        # Reconfirm owner identity for the sensitive operations view; fail closed on identity change.
        try:
            if not headers or identity(headers)!=uid:
                return Response(status_code=403)
        except ValueError:
            return Response(status_code=401)
        except httpx.HTTPStatusError as exc:
            return Response(status_code=401 if exc.response.status_code in (401,403) else 503)
        except Exception:
            return Response(status_code=503)
        db_state='not_checked'
        try:
            h=_health_probe(headers,uid,verify_identity=False) if health is _DEFAULT_HEALTH else health(headers,uid)
            db_state='verified_read' if h.get('status')==200 and h.get('complete') is True and h.get('total')==20 else 'unavailable'
        except ValueError as e:
            if str(e)=='session_expired':return Response(status_code=401)
            db_state='unavailable'
        except Exception:
            db_state='unavailable'
        try:
            from .operations_status import build_overview, provider_snapshot
        except ImportError:
            from operations_status import build_overview, provider_snapshot
        result=build_overview(archive(), auth_config=bool(owner_email() and publishable_key() and session_secret() and _safe_supabase_url()),bundle_ok=bool(bundle_status(check_ignores=False)['ok']),hosted=is_hosted(),db_state=db_state,provider_state='not_checked',provider_results=provider_snapshot())
        return JSONResponse(result)
    if path in ('/workspace', *(base + '/' + s for s in SOURCE_SLUGS)):
        if path == '/workspace' and req.url.query:
            target_proj = req.query_params.get('project') or ''
            if list(req.query_params.keys()) == ['project'] and target_proj in SHELL_SLUGS and target_proj not in SOURCE_SLUGS:
                return RedirectResponse(f'{base}/{target_proj}', 303)
        if path != '/workspace' and req.url.query:
            return Response(status_code=400)
        nav = sidebar('').replace(
            'Local synthetic preview · Historical and live data unavailable',
            'Source workspace · 11 validated archive modules · 1 quality hold · 8 without validated archives',
        )
        return HTMLResponse((HERE / 'workspace.html').read_text(encoding='utf8').replace('NAVIGATION', nav))
    if path == '/ui.js':
        return Response((HERE / 'ui.js').read_bytes(), media_type='text/javascript')
    if path == '/viewer3d.js':
        return Response((HERE / 'viewer3d.js').read_bytes(), media_type='text/javascript')
    if path == '/api/status':
        return JSONResponse(health(headers, uid))
    if path == '/api/terrain-grid':
        return JSONResponse(terrain_grid())
    if path == '/api/archive':
        return JSONResponse(quality_controlled_archive())
    if path.startswith('/api/archive/'):
        target = path[len('/api/archive/') :]
        if target in ARCHIVE_SPECS:
            return JSONResponse(quality_controlled_card(archive(slug=target)))
        return Response(status_code=404)
    if path == '/api/power':
        limited = _rate_guard('live', uid, 45, 60)
        if limited:
            return limited
        w_out = weather()
        _record_provider('02-agriculture', {'mode': w_out.get('mode'), 'observed_at': w_out.get('observed_at'), 'retrieved_at': w_out.get('retrieved')})
        return JSONResponse(w_out)
    if path == '/api/gibs':
        limited = _rate_guard('live', uid, 45, 60)
        if limited:
            return limited
        buf, meta = imagery_live()
        _record_provider('02-agriculture', {'mode': meta.get('mode'), 'observed_at': meta.get('observed_date'), 'retrieved_at': meta.get('retrieved')})
        return Response(
            buf,
            media_type='image/png',
            headers={
                'X-Retrieved': meta['retrieved'],
                'X-Observed-Date': meta['observed_date'],
                'X-Mode': meta['mode'],
                'X-Provider-Cadence': meta['provider_cadence'],
                'X-Cache-Hit': '1' if meta.get('cache_hit') else '0',
            },
        )
    if path.startswith('/api/live/'):
        target = path[len('/api/live/') :]
        if target in ARCHIVE_SPECS:
            limited = _rate_guard('live', uid, 45, 60)
            if limited:
                return limited
            card=quality_controlled_card(live_module(target))
            _record_provider(target,card)
            return JSONResponse(card)
        return Response(status_code=404)
    if path == '/api/firms' and req.method == 'POST':
        limited = _rate_guard('firms', uid, 6, 300)
        if limited:
            return limited
        if identity(headers) != uid:
            raise ValueError('identity_mismatch')
        f_out = fires(headers)
        _record_provider('01-wildfire', {'mode': 'live', 'observed_at': f_out.get('observed_at') or f_out.get('retrieved'), 'retrieved_at': f_out.get('retrieved')})
        return JSONResponse(f_out)
    if path == '/terrain':
        desktop_raw = TERRAIN_FILE
        local_raw = HERE / 'terrain-offline.html'
        target = desktop_raw if (desktop_raw is not None and desktop_raw.exists()) else local_raw
        if target.exists():
            raw = target.read_bytes()
            if hashlib.sha256(raw).hexdigest() != '27a839f049c76902dac8713dbf4fc489d4ec54c28b6119262360f1d3131041a5':
                raise ValueError('terrain_checksum')
            return HTMLResponse(
                raw,
                headers={
                    'Content-Security-Policy': (
                        "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; "
                        "style-src 'unsafe-inline'; img-src data:; frame-ancestors 'none'; base-uri 'none'"
                    )
                },
            )
        t = terrain_grid()
        body = (
            '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<title>Maharashtra · Western Ghats 3D DEM</title>'
            '<style>body{background:#081a29;color:#ecf6ff;font:1rem/1.6 system-ui;margin:2rem auto;max-width:60rem;padding:1rem}'
            'a{color:#78dfdf}nav.top-links{margin-bottom:1rem;display:flex;gap:1rem;flex-wrap:wrap}'
            '.badge{display:inline-block;padding:.2rem .55rem;border-radius:999px;font-size:.78rem;font-weight:700;background:#12453b;color:#8ff2d5;border:1px solid #2b8a75}'
            '.geo3d-box{padding:.75rem;background:#0c1824;border:1px solid #2b4964;border-radius:.5rem}'
            '.geo3d-head{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.5rem;margin-bottom:.5rem}'
            '.geo3d-title{font-weight:600;color:#d6ecff;font-size:.92rem}'
            '.geo3d-controls{display:flex;flex-wrap:wrap;gap:.35rem;margin-bottom:.5rem}'
            '.geo3d-controls button,.geo3d-controls select{padding:.3rem .65rem;background:#143248;color:#ecf6ff;border:1px solid #3c6582;border-radius:.35rem}'
            '.geo3d-controls button[aria-pressed="true"]{background:#65ddc4;color:#081a29;font-weight:700}'
            '.geo3d-canvas{display:block;width:100%;height:420px;border-radius:.45rem;background:#0b1622;touch-action:none}'
            '.geo3d-status{font-size:.88rem;color:#a5e5d8;margin:.45rem 0 0}'
            'button:focus-visible,select:focus-visible,canvas:focus-visible,a:focus-visible{outline:2px solid #78dfdf;outline-offset:2px}</style>'
            '<main><nav class="top-links" aria-label="Terrain navigation"><a href="/workspace">← Source workspace</a><a href="/mission">3D mission map</a></nav>'
            '<h1>Maharashtra · Western Ghats (Copernicus WorldDEM-90)</h1>'
            f'<p id="terrain-status">{t["dem"]} · {t["region"]} ({t["span_km"]} km, {t["spacing_m"]} m spacing, {t["elevation_range_m"][0]}–{t["elevation_range_m"][1]} m {t["datum"]})</p>'
            '<div id="terrain-standalone"></div>'
            f'<p><small>{t.get("attribution", "Copernicus WorldDEM-90")}</small></p>'
            '<script src="/guard.js" defer></script><script src="/viewer3d.js" defer></script><script src="/ui.js" defer></script></main></html>'
        )
        return HTMLResponse(body)
    preview_prefix = '/platform/preview/'
    if path.startswith(preview_prefix):
        r = dispatch(path[len(preview_prefix):], req.url.query)
        if r.media_type == 'text/html':
            return HTMLResponse(
                r.body.decode()
                .replace('<nav aria-label="Projects">', '<nav aria-label="Projects"><a href="/workspace">Source workspace</a>')
                .replace('</head>', '<script defer src="/guard.js"></script></head>')
            )
        return r
    if path == base or path.startswith(base + '/'):
        r = dispatch(path[len(base) :].removeprefix('/'), req.url.query)
        if r.media_type == 'text/html':
            return HTMLResponse(
                r.body.decode()
                .replace('<nav aria-label="Projects">', '<nav aria-label="Projects"><a href="/workspace">Source workspace</a>')
                .replace('</head>', '<script defer src="/guard.js"></script></head>')
            )
        return r
    return Response(status_code=404)


def _healthz(req_origin: str, callback_url: str) -> JSONResponse:
    miss = hosted_missing() if is_hosted() else durable_state.durable_missing()
    supa_ok = _safe_supabase_url() is not None
    pub_ok = bool(publishable_key())
    sec_ok = session_secret() is not None
    email_ok = bool(owner_email())
    bstat = bundle_status(check_ignores=False)
    bundle_ok = bool(bstat['ok'])
    db_cfg = durable_state.state_configured()
    db_active = durable_state.active()
    db_mode = 'postgres_rpc' if db_cfg else ('unconfigured' if db_active else 'local_single_worker')
    db_ready = False
    if db_cfg and not miss:
        try:
            db_ready = durable_state.health_check()
        except DurableStateError:
            db_ready = False
    g_state = google() if (supa_ok and pub_ok and not miss and bundle_ok) else None
    auth_ready = bool(
        bundle_ok and not miss and supa_ok and pub_ok and sec_ok and email_ok and g_state is True
        and (db_ready if db_active else True)
    )
    return JSONResponse(
        {
            'ok': bundle_ok,
            'service': 'cortex-protected',
            'hosted': is_hosted(),
            'auth_ready': auth_ready,
            'durable_state_configured': db_cfg,
            'durable_state_mode': db_mode,
            'durable_state_ready': db_ready,
            'bearer_tokens_persisted': False,
            'production_ready': bool(is_hosted() and db_mode == 'postgres_rpc' and db_ready and auth_ready),
            'supabase_configured': pub_ok,
            'supabase_url_valid': supa_ok,
            'owner_email_configured': email_ok,
            'session_secret_configured': sec_ok,
            'missing_env': miss,
            'google_enabled': g_state,
            'expected_callback': callback_url,
            'bundle_verified': bundle_ok,
            'bundle_files_expected': bstat['files_expected'],
            'bundle_files_verified': bstat['files_verified'],
            'bundle_bytes': bstat['total_bytes'],
            'manifest_sha256': bstat['manifest_sha256'],
            'ui_js_sha256': bstat['ui_js_sha256'],
            'missing_files': bstat['missing_files'],
            'mismatched_files': bstat['mismatched_files'],
            'modules_total': 20,
            'source_modules': len(SOURCE_SLUGS),
            'cadences': list(CADENCES),
        },
        status_code=200,
    )


def route(req: Request) -> Response:
    path = req.url.path
    req_origin, callback_url = request_origin(req)
    if not req_origin or req.scope.get('raw_path', path.encode()) != path.encode() or '//' in path or len(req.url.query) > 1024:
        return Response(status_code=400)
    if req.method == 'POST':
        if req.headers.get('origin') != req_origin or path not in ['/login', '/logout', '/api/firms']:
            return Response(status_code=403)
    elif req.method != 'GET':
        return Response(status_code=405)

    if path == '/api/healthz':
        return _healthz(req_origin, callback_url)

    if is_hosted():
        miss = hosted_missing()
        if miss:
            if path == '/' and 'text/html' in (req.headers.get('accept') or ''):
                msg = (
                    '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
                    '<title>CORTEX · Host setup required</title><style>body{background:#081a29;color:#ecf6ff;font:1rem/1.6 system-ui;margin:10vh auto;max-width:38rem;padding:2rem}main{border-top:3px solid #ffd57c}code{color:#65ddc4}</style>'
                    '<main><h1>Host configuration required</h1><p>Protected authentication is enabled and fails closed until these Vercel environment variables are configured by the owner:</p>'
                    '<ul>' + ''.join(f'<li><code>{m}</code></li>' for m in miss) + '</ul>'
                    f'<p>Also add <code>{callback_url}</code> to Supabase Auth URL Configuration.</p></main></html>'
                )
                return HTMLResponse(msg, status_code=503)
            return JSONResponse({'error': 'server_misconfigured', 'missing': miss}, 503)
        bstat = bundle_status(check_ignores=False)
        if not bstat['ok']:
            return JSONResponse(
                {
                    'error': 'bundle_incomplete',
                    'missing_files': bstat['missing_files'],
                    'mismatched_files': bstat['mismatched_files'],
                },
                503,
            )
    elif durable_state.active():
        miss_durable = durable_state.durable_missing()
        if miss_durable:
            return JSONResponse({'error': 'server_misconfigured', 'missing': miss_durable}, 503)

    if path == '/':
        return login(req, req_origin, callback_url)
    if path == '/guard.js':
        return Response((HERE / 'guard.js').read_bytes(), media_type='text/javascript')
    if path == '/login' and req.method == 'POST':
        return sign_in(req_origin, callback_url)
    if path == '/auth/callback':
        return callback(req, req_origin, callback_url)

    sid = req.cookies.get('cx_sid')
    if path == '/logout' and req.method == 'POST':
        revoke_cookie('sid', sid)
        return _del_auth_cookie(RedirectResponse('/', 303), 'cx_sid', req_origin)

    record = unseal_cookie('sid', sid)
    if not record:
        return RedirectResponse('/', 303) if req.headers.get('sec-fetch-mode') == 'navigate' else Response(status_code=401)
    if path == '/api/session':
        return JSONResponse({'expires': int(record['exp'] * 1000)})
    if path.startswith('/api/') and req.url.query:
        return Response(status_code=400)

    user = (record['u'], _session_headers(record))
    response = render(req, path, user)
    if not unseal_cookie('sid', sid):
        return Response(status_code=401)
    return response


@app.middleware('http')
async def protect(req: Request, call_next):
    try:
        r = await run_in_threadpool(route, req)
    except DurableStateError:
        r = JSONResponse({'error': 'durable_security_unavailable'}, 503)
        if req.url.path == '/auth/callback':
            ro, _ = request_origin(req)
            if ro:
                _del_auth_cookie(r, 'cx_flow', ro)
    except Exception:
        if req.url.path == '/auth/callback':
            ro, _ = request_origin(req)
            r = RedirectResponse('/?blocked', 303)
            if ro:
                _del_auth_cookie(r, 'cx_flow', ro)
        else:
            r = JSONResponse({'error': 'Source unavailable or invalid'}, 503)
    if req.url.path == '/' and req.method == 'GET' and r.status_code < 400:
        supa = _safe_supabase_url()
        if supa:
            r.headers['Content-Security-Policy'] = CSP + ' ' + supa + '/auth/v1/authorize https://accounts.google.com'
    r.headers.setdefault('Content-Security-Policy', CSP)
    r.headers.update(
        {
            'Cache-Control': 'no-store',
            'Referrer-Policy': 'same-origin' if req.url.path in ('/', '/workspace', *(base + '/' + s for s in SOURCE_SLUGS)) else 'no-referrer',
            'X-Content-Type-Options': 'nosniff',
            'Cross-Origin-Resource-Policy': 'same-origin',
        }
    )
    return r
