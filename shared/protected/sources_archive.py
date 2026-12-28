from datetime import datetime, timezone
from pathlib import Path
import base64, hashlib, json, re, sys, zlib


def _src():
    pkg = __package__
    mod = sys.modules.get(f'{pkg}.sources' if pkg else 'sources')
    if mod is not None:
        return mod
    return sys.modules.get('shared.protected.sources') or sys.modules['sources']


def _resolve_terrain_file(path=None):
    if path is not None:return Path(path)
    t = _src().TERRAIN_FILE
    return t if (t is not None and t.exists()) else _src().TERRAIN_LOCAL_FILE


def terrain_grid(path=None):
    target=_resolve_terrain_file(path)
    if path is None and not target.exists() and _src().TERRAIN_GRID_FILE.exists():
        raw=_src().TERRAIN_GRID_FILE.read_bytes()
        if hashlib.sha256(raw).hexdigest()!=_src().TERRAIN_GRID_SHA256:raise ValueError('terrain_grid_sha256')
        data=json.loads(raw.decode('utf8'))
        if 'heights_z' in data and 'heights' not in data:
            data['heights']=json.loads(zlib.decompress(base64.b64decode(data.pop('heights_z'))).decode('utf8'))
        heights=data['heights']
        if not isinstance(heights,list) or len(heights)!=65 or any(not isinstance(r,list) or len(r)!=65 for r in heights):
            raise ValueError('terrain_grid_shape')
        for r in heights:
            for v in r:_src().number(v,500,1500)
        return data
    raw=target.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=_src().TERRAIN_SHA256:raise ValueError('terrain_sha256')
    text=raw.decode('utf8')
    m=re.search(r'const heights=(\[\[.*?\]\]);',text,re.S)
    if not m:raise ValueError('terrain_heights')
    heights=json.loads(m.group(1))
    if not isinstance(heights,list) or len(heights)!=65:raise ValueError('terrain_rows')
    lo,hi=float('inf'),float('-inf')
    for row in heights:
        if not isinstance(row,list) or len(row)!=65:raise ValueError('terrain_cols')
        for v in row:
            _src().number(v,500,1500)
            if v<lo:lo=v
            if v>hi:hi=v
    return {
        'region':'Maharashtra · Western Ghats',
        'center':[73.6825,18.2450],
        'span_km':6.016,
        'spacing_m':94,
        'datum':'EGM2008',
        'dem':'Copernicus WorldDEM-90 (2021 AWS release)',
        'sha256':_src().TERRAIN_SHA256,
        'grid_size':65,
        'elevation_range_m':[round(lo,1),round(hi,1)],
        'heights':heights,
    }

def _validate_context(ctx):
    if ctx is None:return None
    if not isinstance(ctx,dict):raise ValueError('context')
    label=ctx.get('label')
    url=ctx.get('url')
    digest=ctx.get('sha256')
    ret=_src().utc_iso(ctx.get('retrieved_at'))
    if not isinstance(label,str) or not label.strip():raise ValueError('context:label')
    if not isinstance(url,str) or not url.startswith('https://'):raise ValueError('context:url')
    if not isinstance(digest,str) or not re.fullmatch(r'[0-9a-f]{64}',digest):raise ValueError('context:sha256')
    out={'label':label,'url':url,'sha256':digest,'retrieved_at':ret}
    for k in ('provider','location','metric','units','granule_id','time_start'):
        if k in ctx:out[k]=ctx[k]
    if 'rows' in ctx:
        if not isinstance(ctx['rows'],list) or not ctx['rows']:raise ValueError('context:rows')
        out['rows']=ctx['rows']
    return out

def validate_archive_entry(slug,entry):
    if slug not in _src().ARCHIVE_SPECS or not isinstance(entry,dict):raise ValueError(slug)
    spec=_src().ARCHIVE_SPECS[slug]
    for field in ('provider','location','metric','units'):
        if entry.get(field)!=spec[field]:raise ValueError(slug+':'+field)
    url=entry.get('url')
    if not isinstance(url,str) or not url.startswith(spec['url_prefix']):raise ValueError(slug+':url')
    digest=entry.get('sha256')
    if not isinstance(digest,str) or not re.fullmatch(r'[0-9a-f]{64}',digest):raise ValueError(slug+':sha256')
    retrieved=_src().utc_iso(entry.get('retrieved_at'))
    raw_rows=entry.get('rows')
    if not isinstance(raw_rows,list) or not 1<=len(raw_rows)<=100:raise ValueError(slug+':rows')
    lo,hi=spec['bounds']
    rows=[]
    valid_count=0
    expected_len=spec['row_len']
    for row in raw_rows:
        if not isinstance(row,list) or len(row)!=expected_len:raise ValueError(slug+':row')
        ts=row[0]
        if not isinstance(ts,str):raise ValueError(slug+':ts')
        datetime.strptime(ts,spec['time_fmt'])
        val=row[1]
        if val is not None:
            _src().number(val,lo,hi)
            valid_count+=1
        elif expected_len==3:
            raise ValueError(slug+':null')
        if expected_len==3:
            detail=row[2]
            if not isinstance(detail,str) or not detail.strip():raise ValueError(slug+':detail')
            if spec['detail_col']=='quality' and detail not in ('preliminary','verified'):
                raise ValueError(slug+':quality')
            rows.append([ts,val,detail])
        else:
            rows.append([ts,val])
    if valid_count==0:raise ValueError(slug+':empty')
    sources=entry.get('sources')
    product=entry.get('product')
    if spec['provider']=='NASA POWER':
        if not isinstance(product,str) or not product.strip():raise ValueError(slug+':product')
        if not isinstance(sources,list) or not sources or not all(isinstance(s,str) and s.strip() for s in sources):
            raise ValueError(slug+':sources')
    ctx=_validate_context(entry.get('context'))
    date_range=rows[0][0] if len(rows)==1 else f'{rows[0][0]} to {rows[-1][0]}'
    return {
        'slug':slug,
        'project_id':spec['project_id'],
        'title':spec['title'],
        'provider':spec['provider'],
        'product':product,
        'sources':sources or [],
        'region':spec['region'],
        'location':spec['location'],
        'metric':spec['metric'],
        'metric_label':spec['metric_label'],
        'units':spec['unit_display'],
        'raw_units':spec['units'],
        'time_standard':spec['time_std'],
        'observed_at':rows[-1][0],
        'date_range':date_range,
        'retrieved_at':retrieved,
        'sha256':digest,
        'url':url,
        'provenance':spec['provenance'],
        'db_backed':spec['db_backed'],
        'evidence_role':spec['evidence_role'],
        'caveat':spec['caveat'],
        'has_quality':spec['detail_col']=='quality',
        'detail_col':spec['detail_col'],
        'geo':spec['geo'],
        'rows':rows,
        'context':ctx,
    }

def archive(path=None,slug=None):
    target=Path(path) if path else _src().ARCHIVE_FILE
    raw=target.read_bytes()
    if len(raw)>262144:raise ValueError('oversize')
    payload=json.loads(raw.decode('utf8'))
    if not isinstance(payload,dict) or set(payload.keys())!=set(_src().ARCHIVE_SPECS.keys()):
        raise ValueError('archive keys mismatch')
    items={k:validate_archive_entry(k,payload[k]) for k in _src().ARCHIVE_SPECS}
    if slug is not None:
        if slug not in items:raise KeyError(slug)
        return items[slug]
    catalog=[
        {'project_id':i,'slug':s,'name':n,'mode':m,'note':note}
        for i,(s,n,m,note) in enumerate(_src().MODULE_CATALOG,1)
    ]
    return {'items':items,'catalog':catalog,'checked':_src().stamp()}


def status_rows(headers):
    rows=_src().get(_src().supabase_origin()+'/rest/v1/cortex_source_status',
             params={'select':'project_id,source,provenance,observed_at,retrieved_at,fresh_until',
                     'order':'project_id.asc','limit':'50'},
             headers=headers,limit=65536)
    if not isinstance(rows,list):raise ValueError('status_rows')
    now=datetime.now(timezone.utc)
    cleaned=[]
    seen=set()
    counts={'observed':0,'fixture':0,'unknown':0}
    for row in rows:
        if not isinstance(row,dict):raise ValueError('status_row')
        pid=row.get('project_id')
        src=row.get('source')
        prov=row.get('provenance')
        if type(pid) is not int or not 1<=pid<=20 or pid in seen:raise ValueError('project_id')
        seen.add(pid)
        if not isinstance(src,str) or not re.fullmatch(r'[A-Za-z0-9_.-]{1,64}',src):raise ValueError('source')
        if prov not in ('observed','fixture','unknown'):raise ValueError('provenance')
        obs=row.get('observed_at')
        ret=row.get('retrieved_at')
        fresh=row.get('fresh_until')
        if prov=='observed':
            obs_dt=datetime.fromisoformat(_src().utc_iso(obs))
            ret_dt=datetime.fromisoformat(_src().utc_iso(ret))
            if obs_dt>ret_dt:raise ValueError('dates')
            if fresh is not None:
                fresh_dt=datetime.fromisoformat(_src().utc_iso(fresh))
                if fresh_dt<obs_dt:raise ValueError('fresh_until')
                freshness='current' if fresh_dt>=now else 'historical_expired'
            else:
                fresh_dt=None
                freshness='unknown'
            obs_s,ret_s,fresh_s=obs_dt.isoformat(),ret_dt.isoformat(),fresh_dt.isoformat() if fresh_dt else None
        else:
            if obs is not None or ret is not None or fresh is not None:raise ValueError('non_observed_dates')
            obs_s=ret_s=fresh_s=None
            freshness='unknown'
        counts[prov]+=1
        cleaned.append({
            'project_id':pid,'source':src,'provenance':prov,
            'observed_at':obs_s,'retrieved_at':ret_s,'fresh_until':fresh_s,
            'freshness':freshness,
        })
    return {'rows':cleaned,'counts':counts,'total':len(cleaned),'complete':len(seen)==20,'missing_project_ids':sorted(set(range(1,21))-seen)}
