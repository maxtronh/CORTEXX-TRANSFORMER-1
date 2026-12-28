from datetime import date, timedelta, datetime, timezone
from math import isfinite
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit
import base64, copy, httpx, struct, hashlib, json, os, re, time, zlib

PROJECT=os.environ.get('SUPABASE_URL','https://qznjugectoyvvyuumvpi.supabase.co').strip().rstrip('/')


def supabase_origin() -> str:
    raw = (os.environ.get('SUPABASE_URL', PROJECT) or '').strip()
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
GIBS='https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi'
POWER='https://power.larc.nasa.gov/api/temporal/daily/point'
NOAA='https://api.tidesandcurrents.noaa.gov/api/prod/datagetter'
CMR='https://cmr.earthdata.nasa.gov/search/granules.json'
STAC_STATS='https://planetarycomputer.microsoft.com/api/data/v1/item/statistics'
def safe_home() -> Path | None:
    try:
        return Path.home()
    except RuntimeError:
        raw = (os.environ.get('USERPROFILE') or os.environ.get('HOME') or '').strip()
        return Path(raw) if raw else None


HERE=Path(__file__).resolve().parent
ARCHIVE_FILE=HERE/'archive.json'
_HOME=safe_home()
TERRAIN_FILE=(_HOME/'Desktop/CORTEX-Terrain-Offline.html') if _HOME else None
TERRAIN_LOCAL_FILE=HERE/'terrain-offline.html'
TERRAIN_GRID_FILE=HERE/'terrain-grid.json'
TERRAIN_SHA256='27a839f049c76902dac8713dbf4fc489d4ec54c28b6119262360f1d3131041a5'
TERRAIN_GRID_SHA256='9e41eaeb8db2ef51c055c987adcca2c2db5ea0e5707ef82372a53897be904f31'

try:
    from . import durable_state
    from .sources_catalog import ARCHIVE_SPECS, CADENCES, MODULE_CATALOG
except ImportError:
    import durable_state
    from sources_catalog import ARCHIVE_SPECS, CADENCES, MODULE_CATALOG

_CACHE:dict[str,tuple[float,object]]={}
_CACHE_LOCK=Lock()
_RATE:dict[tuple[str,str],list[float]]={}
_RATE_LOCK=Lock()

class RateLimitError(Exception):
    def __init__(self,retry_after:int):
        super().__init__('rate_limited')
        self.retry_after=max(1,int(retry_after))

def check_rate_limit(bucket:str,actor:str,limit:int,window_s:int)->None:
    if durable_state.active():
        allowed,retry=durable_state.consume_rate_limit(bucket,actor,limit,window_s)
        if not allowed:
            raise RateLimitError(retry)
        return
    now=time.time()
    cutoff=now-window_s
    with _RATE_LOCK:
        if len(_RATE)>512:
            for k in list(_RATE):
                if not _RATE[k] or _RATE[k][-1]<=cutoff:
                    _RATE.pop(k,None)
        hits=[t for t in _RATE.get((bucket,actor),[]) if t>cutoff]
        if len(hits)>=limit:
            retry=int(hits[0]+window_s-now)+1
            _RATE[(bucket,actor)]=hits
            raise RateLimitError(retry)
        hits.append(now)
        _RATE[(bucket,actor)]=hits

def _cached(key:str,ttl_s:int,fn):
    now=time.time()
    with _CACHE_LOCK:
        hit=_CACHE.get(key)
        if hit and hit[0]>now:
            val=hit[1]
            return (copy.deepcopy(val) if isinstance(val,(dict,list)) else val),True
    val=fn()
    with _CACHE_LOCK:
        if len(_CACHE)>=64:
            for k in list(_CACHE):
                if _CACHE[k][0]<=now or len(_CACHE)>=64:
                    _CACHE.pop(k,None)
                    if len(_CACHE)<48:break
        _CACHE[key]=(now+ttl_s,copy.deepcopy(val) if isinstance(val,(dict,list)) else val)
    return val,False


def stamp():
    return datetime.now(timezone.utc).isoformat()

def utc_iso(s):
    if not isinstance(s,str) or not s.strip():raise ValueError()
    v=datetime.fromisoformat(s.replace('Z','+00:00'))
    if v.utcoffset()!=timedelta(0):raise ValueError()
    return v.isoformat()

def get(url,params=None,headers=None,limit=1000000,kind='json',follow_redirects=False):
    with httpx.stream('GET',url,params=params,headers=headers,timeout=15,trust_env=False,follow_redirects=follow_redirects) as r:
        r.raise_for_status()
        ct=r.headers.get('content-type','')
        if kind=='png':
            if 'png' not in ct and 'octet-stream' not in ct: raise ValueError()
        elif kind not in ct: raise ValueError()
        buf=bytearray()
        for block in r.iter_bytes(32768):
            if len(buf)+len(block)>limit: raise ValueError()
            buf.extend(block)
    if kind=='png': return bytes(buf)
    return json.loads(buf)

def number(x,lo,hi):
    if type(x) not in (float,int) or not isfinite(x) or not lo<=x<=hi:raise ValueError()
    return x

def _power_series(community,lon,lat,metric_specs,lookback_days=14,take=7):
    end_d=datetime.now(timezone.utc).date()
    start_d=end_d-timedelta(days=lookback_days)
    q={
        'parameters':','.join(k for k,_,_ in metric_specs),
        'community':community,
        'longitude':str(lon),
        'latitude':str(lat),
        'start':start_d.strftime('%Y%m%d'),
        'end':end_d.strftime('%Y%m%d'),
        'format':'JSON',
        'time-standard':'UTC',
    }
    data=get(POWER,q,limit=1000000)
    hdr=data['header']
    if hdr.get('time_standard')!='UTC' or hdr.get('fill_value')!=-999:raise ValueError('power:header')
    glon,glat=data['geometry']['coordinates'][:2]
    if abs(glon-lon)>0.05 or abs(glat-lat)>0.05:raise ValueError('power:coord')
    pdict=data['properties']['parameter']
    for key,units,_ in metric_specs:
        if data['parameters'][key]['units'] not in units:raise ValueError('power:units:'+key)
    all_keys=sorted(pdict[metric_specs[0][0]].keys())
    valid_rows=[]
    for k in all_keys:
        vals=[]
        has_valid=False
        for key,_,(lo,hi) in metric_specs:
            raw=pdict[key].get(k)
            if raw in (-999,None):
                vals.append(None)
            else:
                vals.append(number(raw,lo,hi))
                has_valid=True
        if has_valid:
            valid_rows.append([datetime.strptime(k,'%Y%m%d').date().isoformat(),*vals])
    if not valid_rows:raise ValueError('power:empty')
    rows=valid_rows[-take:]
    url=f"{POWER}?parameters={q['parameters']}&community={community}&longitude={lon}&latitude={lat}&start={q['start']}&end={q['end']}&format=JSON"
    return {
        'rows':rows,
        'product':str(hdr.get('api',{}).get('version','v2')),
        'sources':list(hdr.get('sources') or ['MERRA2']),
        'url':url,
    }

def _weather_live():
    res=_power_series(
        'AG',79.0882,21.1458,
        [('T2M',('C','°C'),(-100,80)),('PRECTOTCORR',('mm/day',),(0,3000))],
        lookback_days=14,take=7,
    )
    now=datetime.now(timezone.utc)
    obs=res['rows'][-1][0]+'T00:00:00+00:00'
    return {
        'rows':res['rows'],
        'retrieved':now.isoformat(),
        'observed_at':obs,
        'fresh_until':(now+timedelta(hours=12)).isoformat(),
        'mode':'live',
        'provider_cadence':CADENCES['02-agriculture'],
        'fallback_reason':None,
        'source':'NASA POWER',
        'product':res['product'],
        'sources':res['sources'],
        'time':'UTC',
        'units':['°C','mm/day'],
        'url':res['url'],
    }

def weather():
    try:
        out,hit=_cached('power:nagpur',300,_weather_live)
        out['cache_hit']=hit
        return out
    except Exception as exc:
        a_rain=archive(slug='03-flood')
        a_temp=archive(slug='02-agriculture')
        temp_val=a_temp['rows'][0][1]
        temp_ts=a_temp['rows'][0][0]
        rows=[[d,None,r] for d,r in a_rain['rows']]
        return {
            'rows':rows,'retrieved':a_rain['retrieved_at'],'observed_at':a_rain['rows'][-1][0]+'T00:00:00+00:00',
            'fresh_until':None,'mode':'archive_fallback','provider_cadence':CADENCES['02-agriculture'],
            'fallback_reason':type(exc).__name__,'cache_hit':False,
            'source':'NASA POWER (verified archive fallback · rainfall context; T2M withheld across mismatched dates)',
            'temperature_context':{'observed_at':temp_ts,'value_c':temp_val,'provider':a_temp['provider'],'note':'Nagpur archive T2M recorded separately on 2024-08-07 12:00 UTC'},
            'time':'UTC','units':['°C','mm/day'],
        }

def _imagery_live_fetch():
    today=datetime.now(timezone.utc).date()
    last_err=None
    for back in (1,2,3,4):
        day=(today-timedelta(days=back)).isoformat()
        try:
            buf=get(GIBS,dict(SERVICE='WMS',VERSION='1.1.1',REQUEST='GetMap',SRS='EPSG:4326',
                 BBOX='78.2,20.5,80,22',WIDTH=512,HEIGHT=384,TIME=day,FORMAT='image/png',
                 STYLES='',LAYERS='VIIRS_NOAA20_CorrectedReflectance_TrueColor'),kind='png')
            if not buf.startswith(bytes.fromhex('89504e470d0a1a0a')) or struct.unpack('>II',buf[16:24])!=(512,384):
                raise ValueError('gibs:png')
            if len(buf)<=4000:raise ValueError('gibs:blank')
            now=datetime.now(timezone.utc)
            return buf,{
                'retrieved':now.isoformat(),'observed_date':day,'mode':'live',
                'provider_cadence':'Daily VIIRS NOAA-20 GIBS orbital swath (~3-6h pass latency)',
                'source':'NASA GIBS VIIRS NOAA-20',
            }
        except Exception as exc:
            last_err=exc
    raise last_err or ValueError('gibs:unavailable')

def imagery_live():
    (buf,meta),hit=_cached('gibs:nagpur',300,_imagery_live_fetch)
    return buf,{**meta,'cache_hit':hit}

def imagery():
    return imagery_live()[0]

def fires(headers):
    d=get(supabase_origin()+'/functions/v1/p01-wildfire',{'region':'IN'},headers,4000000)
    m=d['metadata']
    if d['type']!='FeatureCollection' or m.get('synthetic') or m['region']!='IN' or m['source']!='VIIRS_NOAA20_NRT' or m['days']!=1:raise ValueError()
    if not isinstance(d['features'],list) or len(d['features'])>10000:raise ValueError()
    rows=[]
    latest_acq=None
    for f in d['features']:
        if f['geometry']['type']!='Point':raise ValueError()
        x,y=f['geometry']['coordinates']
        number(x,-180,180);number(y,-90,90)
        if 68.1<=x<=97.5 and 6.7<=y<=37.1:
            acq=utc_iso(f['properties']['acquired_at_utc'])
            rows.append([acq,x,y])
            if latest_acq is None or acq>latest_acq:latest_acq=acq
    ret=utc_iso(m['retrieved_at_utc'])
    fresh=(datetime.fromisoformat(ret)+timedelta(minutes=10)).isoformat()
    return {
        'rows':rows,'retrieved':ret,'observed_at':latest_acq or ret,'fresh_until':fresh,
        'source':m['source'],'mode':'live','provider_cadence':CADENCES['01-wildfire'],
        'cache_hit':bool(m.get('cache_hit')),
    }


try:
    from .sources_live import (
        _cmr_aerosol_context, _live_card, _live_coastal, _live_fetch,
        _live_glacier, _live_ocean, _live_power_module, _live_water,
        _live_worldcover, live_module,
    )
except ImportError:
    from sources_live import (
        _cmr_aerosol_context, _live_card, _live_coastal, _live_fetch,
        _live_glacier, _live_ocean, _live_power_module, _live_water,
        _live_worldcover, live_module,
    )


try:
    from .sources_archive import (
        _resolve_terrain_file, _validate_context, archive,
        status_rows, terrain_grid, validate_archive_entry,
    )
except ImportError:
    from sources_archive import (
        _resolve_terrain_file, _validate_context, archive,
        status_rows, terrain_grid, validate_archive_entry,
    )

if __name__=='__main__':
    for fn in [weather,imagery]:
        try:
            d=fn()
            print(fn.__name__,(len(d),hashlib.sha256(d).hexdigest()) if isinstance(d,bytes) else d['rows'][:2])
        except Exception as e: print(fn.__name__,type(e).__name__,getattr(getattr(e,'response',None),'status_code',None))
