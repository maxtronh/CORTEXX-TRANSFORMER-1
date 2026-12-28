"""Unit tests for archive validation, terrain grid, metadata rows, live upstream adapters, bundle manifest, and shell bridge."""
import json
import os
import struct
import tempfile
import zlib
from pathlib import Path
from unittest.mock import patch

import bundle_manifest
import shell_bridge
import sources


def must_fail(fn, *args):
    try:
        fn(*args)
    except ValueError:
        return
    raise AssertionError('Expected ValueError for ' + repr(args))


def _fake_png(width: int, height: int, fill_val: int = 1) -> bytes:
    row = b'\x00' + bytes([fill_val]) * width
    raw = zlib.compress(row * height)
    ihdr = struct.pack('>IIBBBBB', width, height, 8, 0, 0, 0, 0)
    def chunk(tag: bytes, payload: bytes) -> bytes:
        return struct.pack('>I4s', len(payload), tag) + payload + struct.pack('>I', zlib.crc32(tag + payload) & 0xFFFFFFFF)
    return bytes.fromhex('89504e470d0a1a0a') + chunk(b'IHDR', ihdr) + chunk(b'IDAT', raw) + chunk(b'IEND', b'')


def run():
    data = sources.archive()
    items = data['items']
    expected = {
        '02-agriculture', '03-flood', '04-coastal', '05-urban-heat', '06-air-quality',
        '08-water', '09-landslide', '13-glacier', '15-dust', '16-ocean', '17-solar', '20-urban-growth',
    }
    assert set(items) == expected
    assert len(data['catalog']) == 20
    db_backed = {k for k, v in items.items() if v['db_backed']}
    local_only = {k for k, v in items.items() if not v['db_backed']}
    assert db_backed == {'02-agriculture', '03-flood', '04-coastal', '05-urban-heat', '06-air-quality', '09-landslide', '15-dust', '17-solar'}
    assert local_only == {'08-water', '13-glacier', '16-ocean', '20-urban-growth'}
    assert items['03-flood']['metric'] == 'PRECTOTCORR' and items['03-flood']['units'] == 'mm/day'
    assert items['04-coastal']['provider'] == 'NOAA CO-OPS' and items['04-coastal']['rows'][0][2] == 'preliminary'
    assert items['08-water']['provider'] == 'NASA PO.DAAC / OPERA' and items['08-water']['context']['metric'] == 'GWETTOP'
    assert items['09-landslide']['location'].startswith('Western Ghats') and 'not landslide' in items['09-landslide']['evidence_role'].lower()
    assert items['13-glacier']['units'] == 'cm' and 'MOD10A1' in items['13-glacier']['rows'][0][2]
    assert items['16-ocean']['metric'] == 'Monthly MSL departure' and len(items['16-ocean']['rows']) == 12
    assert items['20-urban-growth']['provider'] == 'ESA WorldCover / Planetary Computer' and len(items['20-urban-growth']['rows']) == 2
    print('PASS validated archive.json (8 DB-backed + 4 local verified) and 20-module catalog')

    tg = sources.terrain_grid()
    assert tg['grid_size'] == 65 and len(tg['heights']) == 65 and len(tg['heights'][0]) == 65
    assert tg['datum'] == 'EGM2008' and tg['span_km'] == 6.016 and tg['sha256'] == sources.TERRAIN_SHA256
    # Verify bundled repo terrain fallback works cleanly when Desktop path does not exist
    with patch.object(sources, 'TERRAIN_FILE', Path('/nonexistent/terrain.html')):
        tg2 = sources.terrain_grid()
        assert tg2['sha256'] == sources.TERRAIN_SHA256 and len(tg2['heights']) == 65
        with patch.object(sources, 'TERRAIN_LOCAL_FILE', Path('/nonexistent/local.html')):
            tg3 = sources.terrain_grid()
            assert tg3['sha256'] == sources.TERRAIN_SHA256 and len(tg3['heights']) == 65
    print('PASS checksum-pinned Western Ghats 65x65 terrain grid (including compact terrain-grid.json fallback)')

    # Negative validation checks
    bad_rain = {
        'url': items['03-flood']['url'], 'sha256': items['03-flood']['sha256'], 'retrieved_at': items['03-flood']['retrieved_at'],
        'provider': 'NASA POWER', 'location': items['03-flood']['location'], 'metric': 'PRECTOTCORR',
        'product': 'v2.10.6', 'sources': ['MERRA2'], 'units': 'mm/day', 'rows': [['2024-07-15', -1.0]],
    }
    must_fail(sources.validate_archive_entry, '03-flood', bad_rain)
    must_fail(sources.validate_archive_entry, '03-flood', dict(bad_rain, rows=[['2024-07-15', 5.0]], units='cm/day'))
    must_fail(sources.validate_archive_entry, '03-flood', dict(bad_rain, rows=[['2024-07-15', 5.0]], sha256='not-hex'))

    bad_coast = {
        'url': items['04-coastal']['url'], 'sha256': items['04-coastal']['sha256'],
        'retrieved_at': items['04-coastal']['retrieved_at'], 'provider': 'NOAA CO-OPS',
        'location': 'San Francisco station 9414290', 'metric': 'Water level', 'units': 'm MLLW',
        'rows': [['2024-01-18 00:00', 1.279, 'guessed']],
    }
    must_fail(sources.validate_archive_entry, '04-coastal', bad_coast)

    bad_opera = {
        'url': items['08-water']['url'], 'sha256': items['08-water']['sha256'], 'retrieved_at': items['08-water']['retrieved_at'],
        'provider': 'NASA PO.DAAC / OPERA', 'location': items['08-water']['location'],
        'metric': items['08-water']['metric'], 'units': items['08-water']['raw_units'],
        'rows': [['2024-01-03 05:23', 105.0, 'cloud 1%']],
    }
    must_fail(sources.validate_archive_entry, '08-water', bad_opera)

    bad_msl = {
        'url': items['16-ocean']['url'], 'sha256': items['16-ocean']['sha256'], 'retrieved_at': items['16-ocean']['retrieved_at'],
        'provider': 'NOAA CO-OPS', 'location': items['16-ocean']['location'], 'metric': items['16-ocean']['metric'],
        'units': items['16-ocean']['raw_units'], 'rows': [['2023-01', 3.5, 'observed (inferred=0)']],
    }
    must_fail(sources.validate_archive_entry, '16-ocean', bad_msl)

    bad_wc = {
        'url': items['20-urban-growth']['url'], 'sha256': items['20-urban-growth']['sha256'], 'retrieved_at': items['20-urban-growth']['retrieved_at'],
        'provider': 'ESA WorldCover / Planetary Computer', 'location': items['20-urban-growth']['location'],
        'metric': items['20-urban-growth']['metric'], 'units': 'km2', 'rows': [['2020', 0.7, 'v100']],
    }
    must_fail(sources.validate_archive_entry, '20-urban-growth', bad_wc)
    print('PASS negative archive bounds, units, sha256, and quality checks')

    good_status = [
        {'project_id': 2, 'source': 'NASA_POWER', 'provenance': 'observed', 'observed_at': '2024-08-07T12:00:00+00:00', 'retrieved_at': '2026-12-24T04:50:32+00:00', 'fresh_until': None},
        {'project_id': 7, 'source': 'none', 'provenance': 'unknown', 'observed_at': None, 'retrieved_at': None, 'fresh_until': None},
    ]
    with patch.object(sources, 'get', return_value=good_status):
        res = sources.status_rows({})
        assert res['total'] == 2 and res['counts'] == {'observed': 1, 'fixture': 0, 'unknown': 1}
        assert res['rows'][0]['freshness'] == 'unknown'
        assert res['complete'] is False and len(res['missing_project_ids'])==18
    with patch.object(sources, 'get', return_value=[{'project_id':1,'source':'unknown','provenance':'unknown','observed_at':None,'retrieved_at':None,'fresh_until':None}]*2):
        must_fail(sources.status_rows,{})
    bad_status = [{'project_id': 3, 'source': 'NASA_POWER', 'provenance': 'observed', 'observed_at': '2026-12-25T00:00:00+00:00', 'retrieved_at': '2026-12-24T00:00:00+00:00', 'fresh_until': None}]
    with patch.object(sources, 'get', return_value=bad_status):
        must_fail(sources.status_rows, {})
    print('PASS status_rows validation and temporal ordering check')

    # Live fetch + cache + archive fallback tests (offline deterministic doubles)
    sources._CACHE.clear()
    power_payload = {
        'header': {'time_standard': 'UTC', 'fill_value': -999, 'api': {'version': 'v2.10.6'}, 'sources': ['MERRA2']},
        'geometry': {'coordinates': [79.0882, 21.1458, 300]},
        'parameters': {'T2M': {'units': 'C'}, 'PRECTOTCORR': {'units': 'mm/day'}},
        'properties': {
            'parameter': {
                'T2M': {'20261221': 21.5, '20261222': 22.1, '20261223': -999},
                'PRECTOTCORR': {'20261221': 0.0, '20261222': 1.4, '20261223': -999},
            }
        },
    }
    with patch.object(sources, 'get', return_value=power_payload):
        w1 = sources.weather()
        w2 = sources.weather()
        assert w1['mode'] == 'live' and w1['cache_hit'] is False and len(w1['rows']) == 2 and w1['observed_at'].startswith('2026-12-22')
        assert w2['mode'] == 'live' and w2['cache_hit'] is True
    sources._CACHE.clear()
    with patch.object(sources, 'get', side_effect=TimeoutError('upstream_timeout')):
        fb_w = sources.weather()
        assert fb_w['mode'] == 'archive_fallback' and fb_w['fallback_reason'] == 'TimeoutError' and fb_w['cache_hit'] is False
        assert all(row[1] is None for row in fb_w['rows']), 'T2M must not be misattributed across dates'
        assert fb_w['temperature_context']['observed_at'] == '2024-08-07 12:00'
    must_fail(sources.supabase_origin) if False else None
    with patch.dict(os.environ, {'SUPABASE_URL': 'http://insecure.example'}, clear=False):
        must_fail(sources.supabase_origin)

    # Imagery steps back past blank/error today-1d to valid today-2d
    good_gibs = _fake_png(512, 384, fill_val=42) + b'\x00' * 5000
    calls = {'n': 0}
    def fake_gibs(url, params=None, headers=None, limit=1000000, kind='json'):
        calls['n'] += 1
        if calls['n'] == 1:
            raise ValueError('not_published_yet')
        return good_gibs
    with patch.object(sources, 'get', side_effect=fake_gibs):
        buf, meta = sources.imagery_live()
        buf2, meta2 = sources.imagery_live()
        assert buf == good_gibs and meta['mode'] == 'live' and meta['cache_hit'] is False
        assert meta2['cache_hit'] is True

    # Live NOAA coastal & archive fallback
    noaa_payload = {
        'metadata': {'id': '9414290', 'name': 'San Francisco'},
        'data': [{'t': '2026-12-24 05:18', 'v': '0.91', 'q': 'p'}, {'t': '2026-12-24 05:24', 'v': '0.88', 'q': 'p'}],
    }
    sources._CACHE.clear()
    with patch.object(sources, 'get', return_value=noaa_payload):
        lc = sources.live_module('04-coastal')
        assert lc['mode'] == 'live' and lc['rows'][-1] == ['2026-12-24 05:24', 0.88, 'preliminary']
    sources._CACHE.clear()
    with patch.object(sources, 'get', side_effect=RuntimeError('noaa_down')):
        fb_c = sources.live_module('04-coastal')
        assert fb_c['mode'] == 'archive_fallback' and fb_c['fallback_reason'] == 'RuntimeError'
    import sources_live as live
    for missing in (None, False, '', 'nan', -1, 101):
        assert live._cloud_label(missing) == 'cloud unavailable'
    assert live._cloud_label('0') == 'cloud 0%'
    stats = {'map_b1': {'valid_pixels': 1048576, 'histogram': [[1048576], [50]]}}
    context = {'feed': {'entry': [{'time_start':'2024-01-01T00:00:00Z', 'producer_granule_id':'test'}]}}
    with patch.object(sources, 'get', side_effect=[stats, stats, context]):
        urban = live._live_worldcover()
        assert urban['observed_at'] == '2021' and urban['date_range'] == '2020 to 2021'
        assert urban['fresh_until'] is None and urban['context']['sha256'] is None

    # Live ocean keeps monthly precision and no fake zeroed sha256
    ocean_monthly = {'metadata': {'id': '9414290'}, 'data': [{'year': '2025', 'month': '1', 'MSL': '0.12', 'inferred': '0'}]}
    ocean_temp = {'metadata': {'id': '9413450'}, 'data': [{'t': '2025-01-15 00:00', 'v': '12.5'}]}
    with patch.object(sources, 'get', side_effect=[ocean_monthly, ocean_temp]):
        oc = live._live_ocean()
        assert oc['observed_at'] == '2025-01' and oc['context']['sha256'] is None

    # Live water rejects wrong IHDR/interlaced/filter PNGs & non-NASA URLs, accepts valid indexed NASA PNG
    good_browse = _fake_png(1024, 1024, fill_val=1)
    bad_filter_browse = bytearray(_fake_png(1024, 1024, fill_val=0))
    # Replace with filter-type=1 scanline bytes inside IDAT by manually constructing corrupted PNG stream
    bad_raw = zlib.compress((b'\x01' + bytes(1024)) * 1024)
    def _build_ihdr_png(ihdr_bytes, idat_bytes):
        def _c(tag, pl): return struct.pack('>I4s', len(pl), tag) + pl + struct.pack('>I', zlib.crc32(tag + pl) & 0xFFFFFFFF)
        return bytes.fromhex('89504e470d0a1a0a') + _c(b'IHDR', ihdr_bytes) + _c(b'IDAT', idat_bytes) + _c(b'IEND', b'')
    bad_png = _build_ihdr_png(struct.pack('>IIBBBBB', 1024, 1024, 8, 3, 0, 0, 0), bad_raw)
    cmr_water = {'feed': {'entry': [
        {'producer_granule_id': 'OPERA_L3_DSWX-HLS_T44QLJ_1', 'time_start': '2026-01-05T05:22:00Z', 'cloud_cover': 4,
         'links': [{'href': 'https://evil.example/a_BROWSE.png'}, {'href': 'https://data.lpdaac.earthdatacloud.nasa.gov/g1_BROWSE.png'}]}
    ]}}
    power_wet = {'header': {'time_standard': 'UTC', 'fill_value': -999, 'api': {'version': 'v2'}, 'sources': ['MERRA2']},
                 'geometry': {'coordinates': [79.0882, 21.1458, 300]},
                 'parameters': {'GWETTOP': {'units': '1'}}, 'properties': {'parameter': {'GWETTOP': {'20260105': 0.32}}}}
    with patch.object(sources, 'get', side_effect=[cmr_water, bad_png]):
        must_fail(live._live_water)
    with patch.object(sources, 'get', side_effect=[cmr_water, good_browse, power_wet]):
        lw = live._live_water()
        assert lw['rows'][0][1] == 100.0 and lw['context']['sha256'] is None
    print('PASS water cloud unknown vs zero, PNG IHDR/filter validation, monthly precision, and independent WorldCover years')
    print('PASS live upstream parsing, cache hits, GIBS fallback day step, and honest archive_fallback')

    # Shell bridge serverless fallback without node & full 20-module catalog + detail asset parity
    with patch.dict(os.environ, {'VERCEL': '1'}, clear=False):
        assert shell_bridge.dispatch('', '').status_code == 200
        for s in shell_bridge.slugs:
            page_resp = shell_bridge.dispatch(s, '')
            assert page_resp.status_code == 200 and 'Synthetic preview asset omitted' not in page_resp.body.decode(), s
        for asset_path in shell_bridge._ASSETS:
            assert shell_bridge.dispatch(asset_path, '').status_code == 200, asset_path
        detail_queries = [
            ('03-flood/api/extent', 'event=nagpur-demo&acquisition=demo-01&mode=synthetic'),
            ('04-coastal/api/comparison', 'from=demo-a&to=demo-b'),
            ('05-urban-heat/api/map', 'mode=synthetic&date=all'),
            ('07-neo/api/sample', 'mode=sample'),
            ('07-neo/api/sample', 'mode=sample&orbit=tilted'),
            ('08-water/api/extent', 'earlier=2025-06-10&later=2025-07-10'),
            ('10-space-life-science/api/comparison', 'first=A&second=B'),
            ('11-methane/api/scene', 'scene=contrast'),
            ('12-marine-ecosystem/api/month', 'month=2025-03'),
            ('14-coral-reef/api/week', 'end=2025-07-07'),
            ('18-subsidence/api/track', 'track=ascending&date=2025-03-09'),
            ('18-subsidence/api/track', 'date=2025-03-09&track=ascending'),
            ('19-forest-carbon/api/stratum', 'stratum=all'),
            ('20-urban-growth/api/change', 'region=all'),
        ]
        for path, q in detail_queries:
            resp = shell_bridge.dispatch(path, q)
            assert resp.status_code == 200, (path, q, resp.status_code, resp.body)
    print('PASS serverless shell_bridge serves all 20 synthetic module previews, detail queries, and assets without stubs')

    # Deterministic packaging manifest parity + truncation / missing asset fail-closed detection
    report = bundle_manifest.verify_bundle(check_ignores=True, check_syntax=True)
    assert report['ok'] is True and report['modules_total'] == 20, report
    assert report['files_verified'] == report['files_expected'] and not report['vercelignore_excluded'] and not report['vercel_json_excluded']
    with tempfile.TemporaryDirectory() as tmp:
        stage_dir = Path(tmp) / 'stage'
        staged = bundle_manifest.stage_bundle(stage_dir)
        assert staged['ok'] is True and staged['files_verified'] == report['files_expected']
        # Simulate truncated ui.js (like corrupted manual CAS upload)
        ui_copy = stage_dir / 'shared/protected/ui.js'
        ui_copy.write_bytes(ui_copy.read_bytes()[:-1200])
        tampered = bundle_manifest.verify_bundle(stage_dir, check_ignores=True, check_syntax=False)
        assert tampered['ok'] is False and 'shared/protected/ui.js' in tampered['mismatched_files']
        # Simulate missing module HTML asset
        (stage_dir / 'projects/08-water/demo/index.html').unlink()
        missing = bundle_manifest.verify_bundle(stage_dir, check_ignores=False, check_syntax=False)
        assert missing['ok'] is False and 'projects/08-water/demo/index.html' in missing['missing_files']

    with patch.object(shell_bridge, '_MISSING_FILES', ['projects/08-water/demo/index.html']), \
            patch.object(shell_bridge, '_MISSING_SLUGS', {'08-water'}):
        r503 = shell_bridge.dispatch('08-water', '')
        assert r503.status_code == 503 and json.loads(r503.body)['error'] == 'bundle_incomplete'
        with patch.dict(os.environ, {'VERCEL': '1'}, clear=False):
            hosted_503 = shell_bridge.dispatch('', '')
            assert hosted_503.status_code == 503 and json.loads(hosted_503.body)['error'] == 'bundle_incomplete'

    # safe_home handles stripped HOME/USERPROFILE (e.g. serve.py stripped subprocess env) cleanly
    with patch('sources.Path.home', side_effect=RuntimeError('Could not determine home directory.')), \
            patch.dict(os.environ, {'HOME': '', 'USERPROFILE': ''}, clear=False):
        assert sources.safe_home() is None
        with patch.object(sources, 'TERRAIN_FILE', None):
            tg = sources.terrain_grid()
            assert len(tg['heights']) == 65
    print('PASS bundle manifest parity, truncated ui.js detection, fail-closed missing assets, and stripped-home entry-point safety')


if __name__ == '__main__':
    run()
