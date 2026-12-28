"""Fail-closed PostgreSQL HTTP/RPC security state adapter for CORTEX NASA 20X.

Persists only SHA-256 digests and coarse module check telemetry via narrow
PostgreSQL SECURITY DEFINER RPCs (`cortex_security` schema). Never stores raw
JWTs, cookies, upstream bearer tokens, PKCE verifiers, emails, or client IPs.
"""
from __future__ import annotations

import hashlib
import os
import re
from urllib.parse import urlsplit

import httpx

_SLUG_RE = re.compile(r'^[0-9]{2}-[a-z0-9-]{1,40}$')
_BUCKET_RE = re.compile(r'^[a-z0-9_]{1,32}$')
_VALID_STATES = frozenset(('response_received', 'archive_fallback', 'quality_hold', 'unavailable'))
_OBS_RE = re.compile(r'^[0-9T:+.Z -]{4,35}$')
_RETRIEVED_RE = re.compile(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::\d{2})?)$')
_LOCAL_RPC_HOSTS = frozenset(('127.0.0.1', 'localhost', '::1'))


class DurableStateError(RuntimeError):
    """Raised whenever durable security storage is required but unavailable or invalid."""


def is_hosted_env() -> bool:
    return bool(os.environ.get('VERCEL') or os.environ.get('VERCEL_ENV') or os.environ.get('CORTEX_HOSTED') == '1')


def require_durable_state() -> bool:
    return bool(is_hosted_env() or os.environ.get('CORTEX_REQUIRE_DURABLE_STATE') == '1')


def durable_requested() -> bool:
    return bool(
        require_durable_state()
        or (os.environ.get('CORTEX_STATE_URL') or '').strip()
        or (os.environ.get('CORTEX_STATE_TOKEN') or '').strip()
        or (os.environ.get('CORTEX_STATE_APIKEY') or '').strip()
    )


def valid_state_url() -> str | None:
    raw = (os.environ.get('CORTEX_STATE_URL') or '').strip()
    if not raw or any(ch in raw for ch in ('*', '\\', ' ', '\t', '\r', '\n', '?')):
        return None
    try:
        parsed = urlsplit(raw)
        port = parsed.port
    except ValueError:
        return None
    host = (parsed.hostname or '').lower()
    if (
        not host
        or '@' in parsed.netloc
        or parsed.username is not None
        or parsed.password is not None
        or parsed.query
        or parsed.fragment
        or not parsed.netloc
    ):
        return None
    if parsed.scheme == 'https':
        pass
    elif parsed.scheme == 'http' and not is_hosted_env() and host in _LOCAL_RPC_HOSTS:
        pass
    else:
        return None
    if port is not None and not (1 <= port <= 65535):
        return None
    path = parsed.path.rstrip('/')
    if '//' in path or '..' in path:
        return None
    return f'{parsed.scheme}://{parsed.netloc.lower()}{path}'


def valid_state_token() -> str | None:
    tok = (os.environ.get('CORTEX_STATE_TOKEN') or '').strip()
    if len(tok) < 32 or any(ch.isspace() for ch in tok):
        return None
    return tok


def state_configured() -> bool:
    return valid_state_url() is not None and valid_state_token() is not None


def durable_missing() -> list[str]:
    if not durable_requested():
        return []
    missing: list[str] = []
    if valid_state_url() is None:
        missing.append('CORTEX_STATE_URL')
    if valid_state_token() is None:
        missing.append('CORTEX_STATE_TOKEN')
    return missing


def active() -> bool:
    return durable_requested()


def _digest_hex(prefix: str, raw: str) -> str:
    if not isinstance(raw, str) or not raw:
        raise DurableStateError('invalid_digest_input')
    return '\\x' + hashlib.sha256((prefix + ':' + raw).encode('utf8')).hexdigest()


def _rpc(fn: str, payload: dict) -> object:
    base = valid_state_url()
    token = valid_state_token()
    if base is None or token is None:
        raise DurableStateError('durable_state_not_configured')
    headers = {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json',
        'Accept-Profile': 'cortex_security',
        'Content-Profile': 'cortex_security',
    }
    apikey = (os.environ.get('CORTEX_STATE_APIKEY') or '').strip()
    if apikey:
        headers['apikey'] = apikey
    try:
        resp = httpx.post(
            f'{base}/rpc/{fn}',
            headers=headers,
            json=payload,
            timeout=3.0,
            trust_env=False,
        )
        if resp.status_code != 200:
            raise DurableStateError(f'rpc_http_{resp.status_code}')
        return resp.json()
    except DurableStateError:
        raise
    except Exception as exc:
        raise DurableStateError('rpc_transport_error') from exc


def health_check() -> bool:
    out = _rpc('health_check', {})
    if out is not True:
        raise DurableStateError('invalid_health_response')
    return True


def register_flow(jti: str, ttl: int) -> bool:
    if type(ttl) is not int or not 1 <= ttl <= 600:
        raise DurableStateError('invalid_flow_ttl')
    out = _rpc('register_flow', {'p_digest': _digest_hex('flow', jti), 'p_ttl': ttl})
    if type(out) is not bool:
        raise DurableStateError('invalid_register_flow_response')
    return out


def claim_flow(jti: str) -> bool:
    out = _rpc('claim_flow', {'p_digest': _digest_hex('flow', jti)})
    if type(out) is not bool:
        raise DurableStateError('invalid_claim_flow_response')
    return out


def revoke_token(jti: str, ttl: int) -> bool:
    if type(ttl) is not int or not 1 <= ttl <= 86400:
        raise DurableStateError('invalid_revoke_ttl')
    out = _rpc('revoke_token', {'p_digest': _digest_hex('sid', jti), 'p_ttl': ttl})
    if type(out) is not bool:
        raise DurableStateError('invalid_revoke_response')
    return out


def is_revoked(jti: str) -> bool:
    out = _rpc('is_revoked', {'p_digest': _digest_hex('sid', jti)})
    if type(out) is not bool:
        raise DurableStateError('invalid_is_revoked_response')
    return out


def consume_rate_limit(bucket: str, actor: str, limit: int, window_s: int) -> tuple[bool, int]:
    if not isinstance(bucket, str) or not _BUCKET_RE.fullmatch(bucket):
        raise DurableStateError('invalid_rate_bucket')
    if type(limit) is not int or not 1 <= limit <= 1000 or type(window_s) is not int or not 1 <= window_s <= 3600:
        raise DurableStateError('invalid_rate_bounds')
    out = _rpc(
        'consume_rate_limit',
        {
            'p_bucket': bucket,
            'p_actor_digest': _digest_hex('actor', actor),
            'p_limit': limit,
            'p_window_s': window_s,
        },
    )
    if not isinstance(out, dict) or type(out.get('allowed')) is not bool or type(out.get('retry_after')) is not int:
        raise DurableStateError('invalid_rate_response')
    return bool(out['allowed']), max(0, int(out['retry_after']))


def record_provider_check(slug: str, state: str, observed_at: str | None, retrieved_at: str | None) -> bool:
    if not isinstance(slug, str) or not _SLUG_RE.fullmatch(slug) or state not in _VALID_STATES:
        return False
    obs = observed_at if isinstance(observed_at, str) and _OBS_RE.fullmatch(observed_at) else None
    ret = retrieved_at if isinstance(retrieved_at, str) and _RETRIEVED_RE.fullmatch(retrieved_at) else None
    out = _rpc(
        'upsert_provider_check',
        {'p_slug': slug, 'p_state': state, 'p_observed_at': obs, 'p_retrieved_at': ret},
    )
    if type(out) is not bool:
        raise DurableStateError('invalid_upsert_provider_response')
    return out


def list_provider_checks() -> dict[str, dict]:
    out = _rpc('get_provider_checks', {})
    if not isinstance(out, list):
        raise DurableStateError('invalid_provider_list_response')
    results: dict[str, dict] = {}
    for item in out:
        if not isinstance(item, dict):
            raise DurableStateError('invalid_provider_row')
        slug = item.get('slug')
        state = item.get('state')
        checked_at = item.get('checked_at')
        if not isinstance(slug, str) or not _SLUG_RE.fullmatch(slug) or state not in _VALID_STATES or not isinstance(checked_at, str):
            raise DurableStateError('invalid_provider_fields')
        obs = item.get('observed_at')
        ret = item.get('retrieved_at')
        results[slug] = {
            'state': state,
            'checked_at': checked_at,
            'observed_at': obs if isinstance(obs, str) else None,
            'retrieved_at': ret if isinstance(ret, str) else None,
        }
    return results
