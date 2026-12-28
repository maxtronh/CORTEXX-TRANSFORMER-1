"""Serverless-safe synthetic preview bridge for the 20 shell04 modules.

Serves the static HTML/JS/CSS and read-only synthetic preview fixtures for
`/platform/projects*` without requiring Node.js or importing heavy wildfire
sub-package dependencies when running in a minimal Python serverless bundle.
"""
from __future__ import annotations

import html
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from urllib.parse import parse_qsl, urlencode
from fastapi import Response

try:
    from .bundle_manifest import MANIFEST_REL, module_asset_specs, verify_bundle
except ImportError:
    from bundle_manifest import MANIFEST_REL, module_asset_specs, verify_bundle

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SHELL04 = ROOT / 'shared/shell04'
FIXTURE_SNAPSHOT = HERE / 'shell-fixtures.json'

base = '/platform/projects'
_HEADERS = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': (
        "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
        "img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; "
        "base-uri 'none'; form-action 'none'"
    ),
}

_MODULE_SPECS = module_asset_specs(ROOT)
entries = [(m['id'], m['title'], m['slug']) for m in _MODULE_SPECS]
slugs = [m['slug'] for m in _MODULE_SPECS]
_MODULE_ASSET_RELS: dict[str, list[str]] = {}
_MISSING_FILES: list[str] = []
_MISSING_SLUGS: set[str] = set()


def _strict_bundle() -> bool:
    return bool(
        os.environ.get('VERCEL')
        or os.environ.get('VERCEL_ENV')
        or os.environ.get('CORTEX_HOSTED') == '1'
        or os.environ.get('CORTEX_STRICT_BUNDLE') == '1'
    )


def sidebar(current: str) -> str:
    items = []
    for i, n, s in entries:
        label = i + ' · ' + html.escape(n)
        if s == '10-space-life-science':
            label += ' · Empty rack telemetry only'
        active = ' aria-current="page"' if s == current else ''
        items.append(f'<li><a href="{base}/{s}"{active}>{label}</a></li>')
    return (
        '<a class="skip" href="#workspace">Skip to content</a><nav aria-label="Projects">'
        '<a href="/platform/projects">CORTEX / NASA 20X</a><ul>' + ''.join(items) + '</ul></nav>'
        '<div id="workspace" tabindex="-1"><header>Local synthetic preview · Historical and live data unavailable</header>'
    )

_ASSETS: dict[str, Path] = {}
for _shared_name, _shared_path in (('session.js', SHELL04 / 'session.js'), ('shell.css', SHELL04 / 'shell.css')):
    if _shared_path.is_file():
        _ASSETS[_shared_name] = _shared_path
    else:
        _MISSING_FILES.append(_shared_path.relative_to(ROOT).as_posix())
if not FIXTURE_SNAPSHOT.is_file():
    _MISSING_FILES.append(FIXTURE_SNAPSHOT.relative_to(ROOT).as_posix())

_PAGES: dict[str, str] = {
    '': (
        '<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1"><title>CORTEX</title>'
        '</head><body><main><h1>Earth and space projects</h1>'
        '<p>Choose a preview in the project menu. Twenty synthetic modules are available for review.</p>'
        '</main></body></html>'
    )
}

for spec in _MODULE_SPECS:
    slug = spec['slug']
    prefix = f'{base}/{slug}/assets/'
    html_src = ROOT / spec['html_rel']
    if not html_src.is_file():
        _MISSING_FILES.append(spec['html_rel'])
        _MISSING_SLUGS.add(slug)
        continue
    page = html_src.read_text(encoding='utf8')
    page = re.sub('<link [^>]*cesium[^>]*>', '', page)
    page = re.sub(r'<a href="https://worldview[^"]*">[^<]*</a>', 'Satellite imagery disabled in this preview.', page)
    _MODULE_ASSET_RELS[slug] = [rel for _, rel in spec['assets']]
    for fname, asset_rel in spec['assets']:
        path = ROOT / asset_rel
        if path.is_file():
            _ASSETS[f'{slug}/assets/{fname}'] = path
        else:
            _MISSING_FILES.append(asset_rel)
            _MISSING_SLUGS.add(slug)
        page = (
            page.replace(f'"./{fname}"', f'"{prefix}{fname}"')
            .replace(f'"/static/{fname}"', f'"{prefix}{fname}"')
            .replace(f'"/{fname}"', f'"{prefix}{fname}"')
        )
    if slug == slugs[5]:
        page = page.replace('<meta charset', '<head><meta charset', 1).replace('<main>', '</head><body><main>') + '</body></html>'
    if slug in slugs[6:]:
        page = page.replace('<body>', '<body><main>').replace('</body>', '</main></body>')
    mode = {slugs[6]: 'data-local="sample"', slugs[7]: 'data-preview="yes"'}.get(slug, 'data-preview="synthetic"')
    if slug in slugs[8:]:
        mode = 'data-preview="yes"'
    _PAGES[slug] = page.replace('<html ', f'<html data-shell="offline" {mode} ')

_ROUTES = dict(zip(slugs, [
    ['india'], ['presets', 'weather'], ['events', 'extent'], ['scenes', 'comparison'],
    ['map'], ['day'], ['sample'], ['extent'], ['scenario'], ['comparison'], ['scene'],
    ['month'], ['pair'], ['week'], ['frames'], ['series'], ['window'], ['track'],
    ['stratum'], ['change'],
]))

_SNAPSHOT_CACHE: dict[str, list] | None = None
_CANON_CACHE: dict[str, list] | None = None


def _canon_key(key: str) -> str:
    prefix, sep, q = key.partition('?')
    if not sep or not q:
        return key
    pairs = parse_qsl(q, keep_blank_values=True)
    if len(pairs) != len({k for k, _ in pairs}):
        return key
    return prefix + '?' + urlencode(sorted(pairs))


def _load_snapshot() -> tuple[dict[str, list], dict[str, list]]:
    global _SNAPSHOT_CACHE, _CANON_CACHE
    if _SNAPSHOT_CACHE is None:
        if FIXTURE_SNAPSHOT.exists():
            raw = json.loads(FIXTURE_SNAPSHOT.read_text(encoding='utf8'))
            _SNAPSHOT_CACHE = raw
            _CANON_CACHE = {_canon_key(k): v for k, v in raw.items()}
        else:
            _SNAPSHOT_CACHE = {}
            _CANON_CACHE = {}
    return _SNAPSHOT_CACHE, _CANON_CACHE

def _module(slug: str) -> str:
    return {'10-space-life-science': '10-space-telemetry', '12-marine-ecosystem': '12-marine', '14-coral-reef': '14-reef'}.get(slug, slug)


def bundle_status(check_ignores: bool = False) -> dict[str, object]:
    """Return runtime bundle verification status combining manifest + shell_bridge checks."""
    report = verify_bundle(ROOT, check_ignores=check_ignores, check_syntax=False)
    missing = sorted(set(report['missing_files']) | set(_MISSING_FILES))
    ok = bool(report['ok']) and not _MISSING_FILES and not _MISSING_SLUGS
    return {
        **report,
        'ok': ok,
        'missing_files': missing,
        'incomplete_modules': sorted(_MISSING_SLUGS),
        'manifest_path': MANIFEST_REL,
    }


def _reply(body: str = '', kind: str = 'text/plain', status: int = 200) -> Response:
    return Response(body, status, media_type=kind, headers=_HEADERS)


def dispatch(path: str, query: str) -> Response:
    if _strict_bundle():
        status = bundle_status(check_ignores=False)
        if not status['ok']:
            return _reply(
                json.dumps({
                    'error': 'bundle_incomplete',
                    'missing_files': status['missing_files'],
                    'mismatched_files': status['mismatched_files'],
                    'incomplete_modules': status['incomplete_modules'],
                }),
                'application/json',
                503,
            )
    if path in _MISSING_SLUGS and not query:
        return _reply(
            json.dumps({
                'error': 'bundle_incomplete',
                'module': path,
                'missing_files': sorted(set(_MISSING_FILES)),
            }),
            'application/json',
            503,
        )
    if path in _PAGES and not query:
        head = '<link href="/platform/projects/shell.css" rel="stylesheet"><script src="/platform/projects/session.js"></script>'
        body = _PAGES[path].replace('</head>', head + '</head>').replace('<body>', '<body>' + sidebar(path)).replace('</body>', '</div></body>')
        return _reply(body, 'text/html')
    if path in _ASSETS and not query:
        code = _ASSETS[path].read_text(encoding='utf8')
        slug = path.split('/')[0]
        if slug in slugs:
            dest = f'{base}/{slug}/api/'
            if slug in slugs[5:]:
                code = code.replace('/api/p' + _module(slug), dest + _ROUTES[slug][0])
            else:
                code = code.replace('/api/p' + slug + '/', dest)
        if path.endswith('/heat-map.mjs'):
            code = code.replace(' cells with values.', ' exported cells with values. Full grid coverage unavailable.')
        if path.endswith('/app.js'):
            code = code.replace('script.onload=start;document.head.append(script);', 'failure();')
            if 'document.head.append(script)' in code:
                return _reply(status=503)
        if path.endswith('/wildfire-live.js'):
            code = code.replace('throw errorFor(response.status)', "throw requestError('Local synthetic fixture unavailable.',true)")
            code = code.replace('NASA FIRMS request timed out.', 'Local fixture timed out.')
            code = code.replace('Checking NASA FIRMS', 'Loading synthetic sample')
            code = code.replace(
                "'/api/v1/fires/live/' + encodeURIComponent(region), {method:'POST', signal}",
                "'/platform/projects/01-wildfire/api/india', {signal, redirect:'error'}",
            )
            if '/api/v1/fires/live/' in code:
                return _reply(status=503)
        return _reply(code, 'text/css' if path.endswith('.css') else 'text/javascript')

    slug, _, endpoint = path.partition('/api/')
    if endpoint not in _ROUTES.get(slug, []):
        return _reply(status=404)

    node_bin = shutil.which('node') if not os.environ.get('VERCEL') else None
    if node_bin:
        try:
            env = {k: os.environ[k] for k in ('SystemRoot', 'PATH') if k in os.environ}
            res = subprocess.run(
                [node_bin, str(SHELL04 / 'fixture.mjs'), _module(slug), endpoint, query],
                capture_output=True, timeout=4, check=True, env=env,
            )
            status, body = json.loads(res.stdout)
            return _reply(json.dumps(body, allow_nan=False), 'application/json', status)
        except (ValueError, subprocess.SubprocessError, OSError):
            pass

    key = f'{_module(slug)}/api/{endpoint}' + (f'?{query}' if query else '')
    snap, canon = _load_snapshot()
    if key in snap:
        status, body = snap[key]
        return _reply(json.dumps(body, allow_nan=False), 'application/json', status)
    if query:
        alt_key = _canon_key(key)
        if alt_key in canon:
            status, body = canon[alt_key]
            return _reply(json.dumps(body, allow_nan=False), 'application/json', status)
    return _reply(json.dumps({'error': 'Synthetic preview fixture unavailable in current runtime'}), 'application/json', 503)
