from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit
import struct, sys, zlib


def _src():
    pkg = __package__
    mod = sys.modules.get(f'{pkg}.sources' if pkg else 'sources')
    if mod is not None:
        return mod
    return sys.modules.get('shared.protected.sources') or sys.modules['sources']


def _live_card(slug,*,rows,url,retrieved_at,observed_at,fresh_until,product=None,sources=None,context=None):
    spec=_src().ARCHIVE_SPECS[slug]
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
        'date_range':date_range,
        'observed_at':observed_at,
        'retrieved_at':retrieved_at,
        'fresh_until':fresh_until,
        'provider_cadence':_src().CADENCES[slug],
        'mode':'live',
        'fallback_reason':None,
        'sha256':'live-response',
        'url':url,
        'provenance':'observed',
        'db_backed':spec['db_backed'],
        'evidence_role':spec['evidence_role'],
        'caveat':spec['caveat'],
        'has_quality':spec['detail_col']=='quality',
        'detail_col':spec['detail_col'],
        'geo':spec['geo'],
        'rows':rows,
        'context':context,
    }

def _cmr_aerosol_context(lon,lat):
    bbox=f'{lon-0.3:.2f},{lat-0.3:.2f},{lon+0.3:.2f},{lat+0.3:.2f}'
    cmr=_src().get(_src().CMR,dict(short_name='MCD19A2',version='061',bounding_box=bbox,sort_key='-start_date',page_size=3),limit=262144)
    entries=cmr.get('feed',{}).get('entry') or []
    if not entries:return None
    top=entries[0]
    return {
        'label':'Paired MODIS Terra/Aqua MCD19A2.061 daily CMR granule provenance',
        'granule_id':str(top.get('producer_granule_id','MCD19A2.061')),
        'time_start':_src().utc_iso(top['time_start']),
        'url':_src().CMR+'?short_name=MCD19A2&version=061&bounding_box='+bbox,
        'sha256':None,
        'retrieved_at':_src().stamp(),
    }

def _live_power_module(slug,metric,units,bounds,lon,lat,community='RE',lookback_days=14,with_aerosol_ctx=False):
    res=_src()._power_series(community,lon,lat,[(metric,units,bounds)],lookback_days=lookback_days,take=7)
    now=datetime.now(timezone.utc)
    obs=res['rows'][-1][0]+'T00:00:00+00:00'
    fresh_delta=timedelta(days=3 if lookback_days>30 else 1)
    ctx=_cmr_aerosol_context(lon,lat) if with_aerosol_ctx else None
    return _live_card(
        slug,rows=res['rows'],url=res['url'],retrieved_at=now.isoformat(),
        observed_at=obs,fresh_until=(now+fresh_delta).isoformat(),
        product=res['product'],sources=res['sources'],context=ctx,
    )

def _live_coastal():
    now=datetime.now(timezone.utc)
    begin=(now-timedelta(hours=2)).strftime('%Y%m%d %H:%M')
    end=now.strftime('%Y%m%d %H:%M')
    params=dict(product='water_level',station='9414290',begin_date=begin,end_date=end,
                units='metric',datum='MLLW',time_zone='gmt',format='json',application='CORTEX')
    data=_src().get(_src().NOAA,params,limit=262144)
    if data.get('metadata',{}).get('id')!='9414290' or not data.get('data'):raise ValueError('noaa:empty')
    rows=[]
    for r in data['data'][-6:]:
        v=_src().number(float(r['v']),-10,10)
        q='preliminary' if r.get('q')=='p' else 'verified' if r.get('q')=='v' else raise_val('noaa:q')
        rows.append([str(r['t']),v,q])
    if not rows:raise ValueError('noaa:rows')
    obs=datetime.strptime(rows[-1][0],'%Y-%m-%d %H:%M').replace(tzinfo=timezone.utc).isoformat()
    return _live_card(
        '04-coastal',rows=rows,url=_src().NOAA+'?product=water_level&station=9414290',
        retrieved_at=now.isoformat(),observed_at=obs,fresh_until=(now+timedelta(minutes=6)).isoformat(),
    )

def raise_val(msg):
    raise ValueError(msg)

def _live_ocean():
    now=datetime.now(timezone.utc)
    begin_y=now.year-1
    end_d=now.strftime('%Y%m%d')
    data=_src().get(_src().NOAA,dict(product='monthly_mean',station='9414290',begin_date=f'{begin_y}0101',end_date=end_d,
                       units='metric',datum='MSL',time_zone='gmt',format='json',application='CORTEX'),limit=262144)
    if data.get('metadata',{}).get('id')!='9414290' or not data.get('data'):raise ValueError('ocean:empty')
    rows=[]
    for r in data['data'][-12:]:
        msl=_src().number(float(r['MSL']),-2.0,2.0)
        qa='observed (inferred=0)' if r.get('inferred')=='0' else f"inferred={r.get('inferred','?')}"
        rows.append([f"{r['year']}-{int(r['month']):02d}",msl,qa])
    if not rows:raise ValueError('ocean:rows')
    temp_data=_src().get(_src().NOAA,dict(product='water_temperature',station='9413450',date='latest',
                            units='metric',time_zone='gmt',format='json',application='CORTEX'),limit=131072)
    ctx=None
    if temp_data.get('metadata',{}).get('id')=='9413450' and temp_data.get('data'):
        trows=[[str(r['t']),_src().number(float(r['v']),-5,45)] for r in temp_data['data'][-3:]]
        ctx={
            'label':'Live secondary coastal context (Monterey station 9413450 water temperature)',
            'provider':'NOAA CO-OPS','location':'Monterey station 9413450',
            'metric':'Water temperature','units':'°C',
            'url':_src().NOAA+'?product=water_temperature&station=9413450&date=latest',
            'sha256':None,'retrieved_at':now.isoformat(),'rows':trows,
        }
    return _live_card(
        '16-ocean',rows=rows,url=_src().NOAA+'?product=monthly_mean&station=9414290',
        retrieved_at=now.isoformat(),observed_at=rows[-1][0],
        fresh_until=(now+timedelta(days=15)).isoformat(),context=ctx,
    )

def _cloud_label(value):
    if isinstance(value, (str, int, float)) and not isinstance(value, bool):
        try:
            percent = float(value)
            if 0 <= percent <= 100:
                return f'cloud {percent:g}%'
        except (ValueError, OverflowError):
            pass
    return 'cloud unavailable'


def _allowed_nasa_url(raw_url):
    parsed=urlsplit(str(raw_url or ''))
    host=(parsed.hostname or '').lower()
    return parsed.scheme=='https' and (host=='nasa.gov' or host.endswith('.nasa.gov') or host.endswith('.earthdata.nasa.gov'))


def _live_water():
    cmr=_src().get(_src().CMR,dict(short_name='OPERA_L3_DSWX-HLS_V1',bounding_box='79.1,21.1,79.9,21.6',sort_key='-start_date',page_size=24),limit=524288)
    entries=cmr.get('feed',{}).get('entry') or []
    rows=[]
    for e in entries:
        gid=str(e.get('producer_granule_id',''))
        if '_T44QLJ_' not in gid:continue
        b_urls=[l['href'] for l in e.get('links',[]) if _allowed_nasa_url(l.get('href')) and str(l.get('href','')).endswith('_BROWSE.png')]
        if not b_urls:continue
        try:
            obs_iso=_src().utc_iso(e.get('time_start'))
            png=_src().get(b_urls[0],limit=262144,kind='png',follow_redirects=False)
            if len(png)<33 or not png.startswith(bytes.fromhex('89504e470d0a1a0a')) or struct.unpack('>II',png[16:24])!=(1024,1024):continue
            if png[24:29] not in (bytes((8,0,0,0,0)), bytes((8,3,0,0,0))):continue
            pos=8;idat=bytearray()
            while pos<len(png):
                ln,ctype=struct.unpack('>I4s',png[pos:pos+8])
                if ctype==b'IDAT':idat.extend(png[pos+8:pos+8+ln])
                pos+=12+ln
            dec=zlib.decompressobj()
            raw_img=dec.decompress(bytes(idat),1024*1025+1)
            if not dec.eof or len(raw_img)!=1024*1025:continue
            c={}
            for y in range(1024):
                off=y*1025
                if raw_img[off]!=0:raise ValueError('opera:filter')
                for px in raw_img[off+1:off+1025]:c[px]=c.get(px,0)+1
            open_px=c.get(1,0);part_px=c.get(2,0);fill_px=c.get(255,0)
            if fill_px>=524288:continue
            pct=round((open_px+part_px)*100.0/1048576,2)
            cc=_cloud_label(e.get('cloud_cover'))
            rows.append([obs_iso[:16].replace('T',' '),pct,f'{cc} · fill {fill_px} px · {e["producer_granule_id"]}'])
            if len(rows)>=3:break
        except Exception:
            continue
    if not rows:raise ValueError('opera:no_valid_browse')
    rows.sort(key=lambda r:r[0])
    wet=_src()._power_series('AG',79.0882,21.1458,[('GWETTOP',('1',),(0,1))],lookback_days=14,take=5)
    now=datetime.now(timezone.utc)
    obs=datetime.strptime(rows[-1][0],'%Y-%m-%d %H:%M').replace(tzinfo=timezone.utc).isoformat()
    return _live_card(
        '08-water',rows=rows,url=_src().CMR+'?short_name=OPERA_L3_DSWX-HLS_V1&bounding_box=79.1,21.1,79.9,21.6',
        retrieved_at=now.isoformat(),observed_at=obs,fresh_until=(now+timedelta(days=2)).isoformat(),
        product='OPERA_L3_DSWX-HLS_V1',sources=['S2A','S2B','L8','L9'],
        context={
            'label':'Live secondary hydrological context (MERRA-2 0-5 cm soil wetness — NOT reservoir extent)',
            'provider':'NASA POWER','location':'Nagpur · 21.1458 N, 79.0882 E','metric':'GWETTOP','units':'1',
            'url':wet['url'],'sha256':None,'retrieved_at':now.isoformat(),'rows':wet['rows'],
        },
    )

def _live_glacier():
    snow=_src()._power_series('RE',79.08,30.91,[('SNODP',('cm',),(0,2000)),('T2M',('C','°C'),(-80,40))],lookback_days=14,take=7)
    cmr=_src().get(_src().CMR,dict(short_name='MOD10A1',version='61',bounding_box='78.8,30.7,79.4,31.1',sort_key='-start_date',page_size=12),limit=524288)
    entries=cmr.get('feed',{}).get('entry') or []
    by_day={}
    for e in entries:
        by_day.setdefault(e['time_start'][:10],e)
    rows=[]
    latest_label='MOD10A1.061'
    if entries:
        latest_date=str(entries[0].get('time_start',''))[:10]
        latest_label=f"{entries[0].get('producer_granule_id','MOD10A1.061')} ({latest_date})"
    for day,sd,temp in snow['rows']:
        g=by_day.get(day)
        qa=f"{g['producer_granule_id']} · {g.get('day_night_flag','DAY')}" if g else 'Latest CMR: '+latest_label
        rows.append([day,sd,f'{temp:.2f} °C · {qa}'])
    now=datetime.now(timezone.utc)
    return _live_card(
        '13-glacier',rows=rows,url=snow['url'],retrieved_at=now.isoformat(),
        observed_at=rows[-1][0]+'T00:00:00+00:00',fresh_until=(now+timedelta(days=1)).isoformat(),
        product=snow['product']+' + MOD10A1.061',sources=['MERRA2','MODIS-Terra'],
        context={
            'label':'Live NSIDC MOD10A1.061 CMR catalog query',
            'granule_id':entries[0]['producer_granule_id'] if entries else 'MOD10A1.061',
            'time_start':_src().utc_iso(entries[0]['time_start']) if entries else now.isoformat(),
            'url':_src().CMR+'?short_name=MOD10A1&version=61&bounding_box=78.8,30.7,79.4,31.1',
            'sha256':None,'retrieved_at':now.isoformat(),
        },
    )

def _live_worldcover():
    rows=[]
    for yr,ver in [('2020','v100'),('2021','v200')]:
        item=f'ESA_WorldCover_10m_{yr}_{ver}_N21E078'
        stats=_src().get(_src().STAC_STATS,dict(collection='esa-worldcover',item=item,assets='map',categorical='true'),limit=131072)
        b1=stats['map_b1']
        counts,codes=b1['histogram']
        by_code=dict(zip(codes,counts))
        total=int(b1['valid_pixels'])
        if total!=1048576:raise ValueError('worldcover:pixels')
        pct=round(int(by_code.get(50,0))*100.0/total,3)
        qa=f'{ver} · 100% valid ({total:,} overview px) · crop {by_code.get(40,0):,} · tree {by_code.get(10,0):,} · water {by_code.get(80,0):,}'
        rows.append([yr,pct,qa])
    mcd=_src().get(_src().CMR,dict(short_name='MCD12Q1',version='061',bounding_box='78.9,21.0,79.3,21.3',sort_key='-start_date',page_size=2),limit=262144)
    latest=mcd['feed']['entry'][0]
    now=datetime.now(timezone.utc)
    return _live_card(
        '20-urban-growth',rows=rows,url=_src().STAC_STATS+'?collection=esa-worldcover&item=ESA_WorldCover_10m_2021_v200_N21E078',
        retrieved_at=now.isoformat(),observed_at=rows[-1][0],
        fresh_until=None,
        product='v100 (2020) / v200 (2021)',sources=['Sentinel-1','Sentinel-2'],
        context={
            'label':'Live NASA LPCLOUD MCD12Q1 v061 annual land-cover granule',
            'granule_id':latest['producer_granule_id'],'time_start':_src().utc_iso(latest['time_start']),
            'url':_src().CMR+'?short_name=MCD12Q1&version=061&bounding_box=78.9,21.0,79.3,21.3',
            'sha256':None,'retrieved_at':now.isoformat(),
        },
    )

def _live_fetch(slug):
    if slug=='02-agriculture':return _live_power_module(slug,'T2M',('C','°C'),(-100,80),79.0882,21.1458,'AG')
    if slug=='03-flood':return _live_power_module(slug,'PRECTOTCORR',('mm/day',),(0,3000),79.0882,21.1458,'AG')
    if slug=='04-coastal':return _live_coastal()
    if slug=='05-urban-heat':return _live_power_module(slug,'TS',('C','°C'),(-100,100),79.0882,21.1458,'AG')
    if slug=='06-air-quality':return _live_power_module(slug,'AOD_55',('dimensionless',),(0,10),79.0882,21.1458,'RE',lookback_days=210,with_aerosol_ctx=True)
    if slug=='08-water':return _live_water()
    if slug=='09-landslide':return _live_power_module(slug,'PRECTOTCORR',('mm/day',),(0,3000),73.6825,18.2450,'AG')
    if slug=='13-glacier':return _live_glacier()
    if slug=='15-dust':return _live_power_module(slug,'AOD_55',('dimensionless',),(0,10),70.9083,26.9157,'RE',lookback_days=210,with_aerosol_ctx=True)
    if slug=='16-ocean':return _live_ocean()
    if slug=='17-solar':return _live_power_module(slug,'ALLSKY_SFC_SW_DWN',('kW-hr/m^2/day',),(0,15),71.9150,27.5390,'RE',lookback_days=210)
    if slug=='20-urban-growth':return _live_worldcover()
    raise KeyError(slug)

def live_module(slug):
    if slug not in _src().ARCHIVE_SPECS:raise KeyError(slug)
    try:
        out,hit=_src()._cached('live:'+slug,120,lambda:_live_fetch(slug))
        out['cache_hit']=hit
        return out
    except Exception as exc:
        fb=_src().archive(slug=slug)
        fb['mode']='archive_fallback'
        fb['fallback_reason']=type(exc).__name__
        fb['provider_cadence']=_src().CADENCES[slug]
        fb['fresh_until']=None
        fb['cache_hit']=False
        last_ts=fb['rows'][-1][0]
        fb['observed_at']=last_ts
        return fb
