"""Deterministic runtime bundle manifest and verification for CORTEX NASA 20X.

Enumerates every file required for the unified 20-module protected web app and
verifies exact size, SHA-256, and SHA-1 parity alongside `.vercelignore` and
`vercel.json` exclusion checks so incomplete or truncated deployments (such as
a truncated `ui.js` or omitted `projects/*` assets) fail fast and visibly.
"""
from __future__ import annotations

import argparse
import ast
import fnmatch
import hashlib
import json
import re
import shutil
import sys
from pathlib import Path, PurePosixPath

DEFAULT_ROOT = Path(__file__).resolve().parents[2]
MANIFEST_REL = 'shared/protected/bundle-manifest.json'
INDEX_REL = 'CORTEXX_TRANSFORMERS_Diagrams_and_Workflows/PROJECT_DIAGRAMS_INDEX.md'

_FILE_GROUPS: list[list[str]] = [
    ['wildfire-live.js', 'india.js'],
    ['app.css', 'app.js'],
    ['view.mjs', 'contract.mjs'],
    ['map.mjs', 'contract.mjs'],
    ['heat-map.mjs', 'heat-contract.mjs'],
    ['view.mjs', 'contract.mjs'],
    ['viewer.mjs', 'contract.mjs', 'geometry.mjs'],
    ['view.mjs', 'contract.mjs', 'extent.mjs'],
    *[
        ['view.mjs', 'contract.mjs', m + '.mjs']
        for m in (
            'screen', 'telemetry', 'column', 'marine', 'tracks', 'heat',
            'swath', 'level', 'solar', 'los', 'forest', 'growth',
        )
    ],
]

_FUNCTION_MODULES = frozenset({
    'contract.mjs', 'geometry.mjs', 'extent.mjs', 'screen.mjs', 'telemetry.mjs',
    'column.mjs', 'marine.mjs', 'tracks.mjs', 'heat.mjs', 'swath.mjs',
    'level.mjs', 'solar.mjs', 'los.mjs', 'forest.mjs', 'growth.mjs',
})

_CORE_BUILD_FILES = (
    'requirements.txt',
    'vercel.json',
)

_CORE_RUNTIME_FILES = (
    'main.py',
    INDEX_REL,
    'shared/protected/app.py',
    'shared/protected/bundle_manifest.py',
    'shared/protected/durable_state.py',
    'shared/protected/sources.py',
    'shared/protected/sources_archive.py',
    'shared/protected/sources_catalog.py',
    'shared/protected/sources_live.py',
    'shared/protected/sources_specs.py',
    'shared/protected/shell_bridge.py',
    'shared/protected/archive.json',
    'shared/protected/shell-fixtures.json',
    'shared/protected/terrain-grid.json',
    'shared/protected/login.html',
    'shared/protected/workspace.html',
    'shared/protected/guard.js',
    'shared/protected/ui.js',
    'shared/protected/viewer3d.js',
    'shared/protected/admin.html',
    'shared/protected/admin.js',
    'shared/protected/admin.css',
    'shared/protected/operations_status.py',
    'shared/protected/mission_vendor/maplibre-gl.mjs',
    'shared/protected/mission_vendor/maplibre-gl-shared.mjs',
    'shared/protected/mission_vendor/maplibre-gl-worker.mjs',
    'shared/protected/mission_vendor/maplibre-gl.css',
    'shared/protected/mission_vendor/LICENSE.maplibre',
    'shared/mission-review/index.html',
    'shared/mission-review/app.js',
    'shared/mission-review/style.css',
    'shared/shell04/session.js',
    'shared/shell04/shell.css',
    'shared/shell04/india.html',
    'shared/shell04/india.js',
)


def module_id(slug: str) -> str:
    """Map directory slug to shared shell04 / supabase function identifier."""
    return {
        '10-space-life-science': '10-space-telemetry',
        '12-marine-ecosystem': '12-marine',
        '14-coral-reef': '14-reef',
    }.get(slug, slug)


def parse_index_entries(root: Path) -> list[tuple[str, str, str]]:
    """Return all 20 ordered `(index, title, slug)` tuples from PROJECT_DIAGRAMS_INDEX.md."""
    index_path = root / INDEX_REL
    if not index_path.is_file():
        raise FileNotFoundError(f'Missing index file: {INDEX_REL}')
    entries = re.findall(
        r'^- \[(\d\d) — ([^]]+)\]\(projects/([a-z0-9-]+)/',
        index_path.read_text(encoding='utf8'),
        re.M,
    )
    if [i for i, _, _ in entries] != [f'{i:02}' for i in range(1, 21)]:
        raise ValueError(f'Expected 20 sequential modules in {INDEX_REL}, found {len(entries)}')
    return entries


def module_asset_specs(root: Path) -> list[dict]:
    """Single source of truth for each of the 20 module HTML + static/function asset paths."""
    entries = parse_index_entries(root)
    slugs = [slug for _, _, slug in entries]
    specs: list[dict] = []
    for (num, title, slug), files in zip(entries, _FILE_GROUPS):
        folder_rel = f'projects/{slug}/static'
        if slug == slugs[0]:
            folder_rel = f'projects/{slug}/src/wildfire_intelligence/static'
        elif slug == slugs[4]:
            folder_rel = f'projects/{slug}/src/urban_heat_intelligence/static'
        elif slug in slugs[5:]:
            sub = 'orbit-demo' if slug == slugs[6] else 'telemetry-demo' if slug == slugs[9] else 'demo'
            folder_rel = f'projects/{slug}/{sub}'

        html_rel = (
            'shared/shell04/india.html'
            if slug == slugs[0]
            else f'{folder_rel}/heat-map.html'
            if slug == slugs[4]
            else f'{folder_rel}/index.html'
        )
        file_list = [*files, 'display.mjs'] if slug == '17-solar' else list(files)
        assets: list[tuple[str, str]] = []
        for fname in file_list:
            if fname in _FUNCTION_MODULES:
                rel = f'supabase/functions/p{module_id(slug)}/{fname}'
            elif fname == 'india.js':
                rel = 'shared/shell04/india.js'
            else:
                rel = f'{folder_rel}/{fname}'
            assets.append((fname, rel))

        specs.append({
            'id': num,
            'title': title,
            'slug': slug,
            'module_id': module_id(slug),
            'folder_rel': folder_rel,
            'html_rel': html_rel,
            'assets': assets,
        })
    return specs


def collect_runtime_files(root: Path, include_build_files: bool = True) -> list[str]:
    """Return sorted unique relative POSIX paths required by the protected application."""
    paths: set[str] = set(_CORE_RUNTIME_FILES)
    if include_build_files:
        paths.update(_CORE_BUILD_FILES)
    for spec in module_asset_specs(root):
        paths.add(spec['html_rel'])
        for _, rel in spec['assets']:
            paths.add(rel)
    return sorted(paths)


def _hashes(raw: bytes) -> dict[str, object]:
    return {
        'size': len(raw),
        'sha256': hashlib.sha256(raw).hexdigest(),
        'sha1': hashlib.sha1(raw).hexdigest(),
    }


def _manifest_digest(records: list[dict[str, object]]) -> str:
    payload = '\n'.join(f"{r['path']}:{r['size']}:{r['sha256']}" for r in records)
    return hashlib.sha256(payload.encode('utf8')).hexdigest()


def build_manifest(root: Path = DEFAULT_ROOT) -> dict[str, object]:
    """Compute exact file size + SHA-256/SHA-1 manifest for all runtime & build files."""
    specs = module_asset_specs(root)
    rel_paths = collect_runtime_files(root, include_build_files=True)
    files: list[dict[str, object]] = []
    missing: list[str] = []
    for rel in rel_paths:
        target = root / rel
        if not target.is_file():
            missing.append(rel)
            continue
        meta = _hashes(target.read_bytes())
        files.append({'path': rel, **meta})
    if missing:
        raise FileNotFoundError(f'Missing runtime files while building manifest: {missing}')
    return {
        'schema': 'cortex-bundle-manifest/v1',
        'module_count': len(specs),
        'file_count': len(files),
        'total_bytes': sum(int(r['size']) for r in files),
        'manifest_sha256': _manifest_digest(files),
        'files': files,
    }


def write_manifest(root: Path = DEFAULT_ROOT, output_rel: str = MANIFEST_REL) -> dict[str, object]:
    """Write deterministic manifest JSON to disk."""
    manifest = build_manifest(root)
    out_path = root / output_rel
    out_path.write_text(json.dumps(manifest, indent=2, sort_keys=False) + '\n', encoding='utf8', newline='\n')
    return manifest


def _match_ignore_pattern(rel_posix: str, pattern: str) -> bool:
    """Match a POSIX relative path against a single .gitignore / .vercelignore rule."""
    pat = pattern.strip()
    if not pat:
        return False
    dir_only = pat.endswith('/')
    if dir_only:
        pat = pat.rstrip('/')
    anchored = pat.startswith('/')
    if anchored:
        pat = pat.lstrip('/')

    parts = PurePosixPath(rel_posix).parts
    if '/' not in pat and not anchored:
        # Unanchored single-segment pattern matches basename OR any directory prefix segment.
        return any(fnmatch.fnmatchcase(seg, pat) for seg in parts)

    if pat.endswith('/*') or pat.endswith('/**'):
        prefix = pat.rsplit('/', 1)[0]
        if fnmatch.fnmatchcase(rel_posix, prefix) or rel_posix.startswith(prefix + '/'):
            return True
    if fnmatch.fnmatchcase(rel_posix, pat):
        return True
    # Also allow directory match when pattern names a folder path (e.g. projects/*/tests).
    if '/' in pat:
        for i in range(1, len(parts)):
            parent = '/'.join(parts[:i])
            if fnmatch.fnmatchcase(parent, pat):
                return True
    return False


def _expand_braces(glob_expr: str) -> list[str]:
    m = re.search(r'\{([^{}]+)\}', glob_expr)
    if not m:
        return [glob_expr]
    prefix, body, suffix = glob_expr[:m.start()], m.group(1), glob_expr[m.end():]
    out: list[str] = []
    for opt in body.split(','):
        out.extend(_expand_braces(prefix + opt.strip() + suffix))
    return out


def check_ignore_rules(root: Path = DEFAULT_ROOT, paths: list[str] | None = None) -> dict[str, list[str]]:
    """Verify neither `.vercelignore` nor `vercel.json` excludes required runtime files."""
    if paths is None:
        paths = collect_runtime_files(root, include_build_files=True)
    all_build_paths = sorted({*paths, MANIFEST_REL})

    vercelignore_excluded: list[str] = []
    vi_path = root / '.vercelignore'
    if vi_path.is_file():
        rules: list[tuple[bool, str]] = []
        for raw_line in vi_path.read_text(encoding='utf8').splitlines():
            line = raw_line.strip()
            if not line or line.startswith('#'):
                continue
            neg = line.startswith('!')
            rules.append((neg, line[1:] if neg else line))
        for rel in all_build_paths:
            ignored = False
            for neg, pat in rules:
                if _match_ignore_pattern(rel, pat):
                    ignored = not neg
            if ignored:
                vercelignore_excluded.append(rel)

    vercel_json_excluded: list[str] = []
    vj_path = root / 'vercel.json'
    if vj_path.is_file():
        vj = json.loads(vj_path.read_text(encoding='utf8'))
        excl_expr = ((vj.get('functions') or {}).get('main.py') or {}).get('excludeFiles') or ''
        patterns = _expand_braces(excl_expr) if excl_expr else []
        for rel in sorted({*collect_runtime_files(root, include_build_files=False), MANIFEST_REL}):
            if any(_match_ignore_pattern(rel, pat) for pat in patterns):
                vercel_json_excluded.append(rel)

    return {
        'vercelignore_excluded': vercelignore_excluded,
        'vercel_json_excluded': vercel_json_excluded,
    }


def verify_bundle(root: Path = DEFAULT_ROOT, check_ignores: bool = True, check_syntax: bool = False) -> dict[str, object]:
    """Verify index count, manifest presence, SHA-256/SHA-1/size parity, and optional ignore/syntax checks."""
    manifest_path = root / MANIFEST_REL
    missing_files: list[str] = []
    mismatched_files: list[str] = []
    syntax_errors: list[str] = []
    expected_map: dict[str, dict[str, object]] = {}
    manifest_sha = ''
    expected_count = 0
    verified_bytes = 0
    module_count = 0
    ui_sha256 = ''

    try:
        entries = parse_index_entries(root)
        module_count = len(entries)
    except Exception:
        entries = []

    required_paths = set(_CORE_RUNTIME_FILES) | set(_CORE_BUILD_FILES)
    if entries:
        required_paths = set(collect_runtime_files(root, include_build_files=True))

    if not manifest_path.is_file():
        missing_files.append(MANIFEST_REL)
    else:
        try:
            doc = json.loads(manifest_path.read_text(encoding='utf8'))
            manifest_sha = str(doc.get('manifest_sha256') or '')
            for rec in doc.get('files') or []:
                rel = str(rec.get('path') or '')
                if rel:
                    expected_map[rel] = rec
            expected_count = len(expected_map)
        except Exception as exc:
            mismatched_files.append(f'{MANIFEST_REL} ({type(exc).__name__})')

    all_paths = sorted(required_paths | set(expected_map))
    verified_count = 0
    for rel in all_paths:
        target = root / rel
        if not target.is_file():
            missing_files.append(rel)
            continue
        raw = target.read_bytes()
        meta = _hashes(raw)
        if rel == 'shared/protected/ui.js':
            ui_sha256 = str(meta['sha256'])
        if rel not in expected_map:
            mismatched_files.append(rel)
            continue
        exp = expected_map[rel]
        if (
            meta['size'] != exp.get('size')
            or meta['sha256'] != exp.get('sha256')
            or meta['sha1'] != exp.get('sha1')
        ):
            mismatched_files.append(rel)
            continue
        verified_count += 1
        verified_bytes += int(meta['size'])

        if check_syntax:
            if rel.endswith('.py'):
                try:
                    ast.parse(raw.decode('utf8'), filename=rel)
                except SyntaxError as exc:
                    syntax_errors.append(f'{rel}:{exc.lineno}: {exc.msg}')
            elif rel.endswith('.json'):
                try:
                    json.loads(raw.decode('utf8'))
                except ValueError as exc:
                    syntax_errors.append(f'{rel}: {exc}')

    if expected_map and _manifest_digest([{'path': k, **expected_map[k]} for k in sorted(expected_map)]) != manifest_sha:
        # Digest mismatch only if expected_map rows were tampered relative to manifest_sha256.
        if manifest_sha != _manifest_digest(list(expected_map.values())):
            mismatched_files.append(MANIFEST_REL)

    ignores = (
        check_ignore_rules(root, sorted(required_paths))
        if check_ignores
        else {'vercelignore_excluded': [], 'vercel_json_excluded': []}
    )
    ok = (
        module_count == 20
        and expected_count > 0
        and verified_count == expected_count
        and not missing_files
        and not mismatched_files
        and not ignores['vercelignore_excluded']
        and not ignores['vercel_json_excluded']
        and not syntax_errors
    )
    return {
        'ok': ok,
        'modules_total': module_count,
        'files_expected': expected_count or len(all_paths),
        'files_verified': verified_count,
        'total_bytes': verified_bytes,
        'manifest_sha256': manifest_sha,
        'ui_js_sha256': ui_sha256,
        'missing_files': sorted(set(missing_files)),
        'mismatched_files': sorted(set(mismatched_files)),
        'vercelignore_excluded': ignores['vercelignore_excluded'],
        'vercel_json_excluded': ignores['vercel_json_excluded'],
        'syntax_errors': syntax_errors,
    }


def stage_bundle(dest_dir: Path, root: Path = DEFAULT_ROOT) -> dict[str, object]:
    """Copy ONLY verified manifest files + manifest into `dest_dir` and re-verify."""
    res = verify_bundle(root, check_ignores=True, check_syntax=True)
    if not res['ok']:
        raise RuntimeError(f'Cannot stage invalid bundle: {res}')
    doc = json.loads((root / MANIFEST_REL).read_text(encoding='utf8'))
    if dest_dir.exists():
        shutil.rmtree(dest_dir)
    dest_dir.mkdir(parents=True, exist_ok=True)
    for rel in [*(r['path'] for r in doc['files']), MANIFEST_REL, '.vercelignore']:
        src = root / rel
        if src.is_file():
            dst = dest_dir / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
    return verify_bundle(dest_dir, check_ignores=True, check_syntax=True)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description='CORTEX runtime bundle manifest generator and verifier')
    parser.add_argument('--root', type=Path, default=DEFAULT_ROOT)
    parser.add_argument('--write', action='store_true', help='Write shared/protected/bundle-manifest.json')
    parser.add_argument('--verify', action='store_true', help='Verify manifest parity, ignore rules, and syntax')
    parser.add_argument('--stage', type=Path, help='Stage clean deployable bundle into directory and verify')
    args = parser.parse_args(argv)

    root = args.root.resolve()
    if args.write:
        manifest = write_manifest(root)
        ignores = check_ignore_rules(root)
        print(json.dumps({
            'wrote': MANIFEST_REL,
            'modules': manifest['module_count'],
            'files': manifest['file_count'],
            'total_bytes': manifest['total_bytes'],
            'manifest_sha256': manifest['manifest_sha256'],
            **ignores,
        }, indent=2))
        if ignores['vercelignore_excluded'] or ignores['vercel_json_excluded']:
            return 2

    if args.stage is not None:
        staged = stage_bundle(args.stage.resolve(), root)
        print(json.dumps({'staged': str(args.stage.resolve()), **staged}, indent=2))
        return 0 if staged['ok'] else 1

    if args.verify or not args.write:
        report = verify_bundle(root, check_ignores=True, check_syntax=True)
        print(json.dumps(report, indent=2))
        return 0 if report['ok'] else 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
