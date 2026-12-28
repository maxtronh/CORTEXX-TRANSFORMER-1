"""Manual, keyless, bounded archive capture. No DB access. Writes a new review file only."""
from datetime import datetime,timezone,timedelta
from pathlib import Path
import json,hashlib,math,struct,sys,zlib
import httpx

def read(url,params=None,kind='json',limit=262144):
    with httpx.stream('GET',url,params=params,timeout=15,trust_env=False,follow_redirects=True) as response:
        response.raise_for_status()
        ct=response.headers.get('content-type','')
        if kind=='json' and 'json' not in ct:raise ValueError(ct)
        if kind=='png' and 'image/png' not in ct and 'octet-stream' not in ct:raise ValueError(ct)
        buf=bytearray()
        for block in response.iter_bytes(8192):
            buf.extend(block)
            if len(buf)>limit:raise ValueError('oversize')
        info=dict(url=str(response.url),sha256=hashlib.sha256(buf).hexdigest(),
                  retrieved_at=datetime.now(timezone.utc).isoformat())
        if kind=='png':
            if not bytes(buf).startswith(bytes.fromhex('89504e470d0a1a0a')):raise ValueError('not png')
            return bytes(buf),info
        return json.loads(buf),info

def power(metric,start,count,unit,bounds,hourly=False,lon=79.0882,lat=21.1458,location='Nagpur · 21.1458 N, 79.0882 E',community='RE'):
    day=datetime.strptime(start,'%Y%m%d')
    keys=[(day+timedelta(days=i)).strftime('%Y%m%d') for i in range(count)]
    period='hourly' if hourly else 'daily'
    data,info=read('https://power.larc.nasa.gov/api/temporal/'+period+'/point',
        {'parameters':metric,'community':community,'longitude':lon,'latitude':lat,
         'start':start,'end':keys[-1],'format':'JSON','time-standard':'UTC'})
    h=data['header']
    assert h['time_standard']=='UTC' and h['start']==start and h['end']==keys[-1]
    assert h['fill_value']==-999 and data['parameters'][metric]['units']==unit
    glon,glat=data['geometry']['coordinates'][:2]
    assert abs(glon-lon)<.001 and abs(glat-lat)<.001
    series=data['properties']['parameter'][metric]
    if hourly:keys=[start+str(i).zfill(2) for i in range(24)]
    assert set(series)==set(keys)
    rows=[]
    for k in keys:
        x=series[k]
        if x==-999:x=None
        if x is not None and (type(x) not in (float,int) or not math.isfinite(x) or not bounds[0]<=x<=bounds[1]):raise ValueError(metric)
        if not hourly or k.endswith('12'):
            rows.append([datetime.strptime(k,'%Y%m%d%H' if hourly else '%Y%m%d').strftime('%Y-%m-%d %H:00' if hourly else '%Y-%m-%d'),x])
    assert any(x is not None for _,x in rows)
    return dict(**info,provider='NASA POWER',location=location,metric=metric,
        product=h['api']['version'],sources=h['sources'],units=unit,rows=rows)

def coastal():
    data,info=read('https://api.tidesandcurrents.noaa.gov/api/prod/datagetter',
        dict(product='water_level',station='9414290',begin_date='20240118 00:00',end_date='20240118 00:12',
             units='metric',datum='MLLW',time_zone='gmt',format='json',application='CORTEX'))
    assert data['metadata']['id']=='9414290' and data['metadata']['name']=='San Francisco'
    assert len(data['data'])==3
    rows=[]
    for i,r in enumerate(data['data']):
        assert r['t']=='2024-01-18 00:'+str(i*6).zfill(2) and r['q'] in ['v','p'] and r['f']=='0,0,0,0'
        assert -10<float(r['v'])<10
        rows.append([r['t'],float(r['v']),'preliminary' if r['q']=='p' else 'verified'])
    return dict(**info,provider='NOAA CO-OPS',location='San Francisco station 9414290',metric='Water level',units='m MLLW',rows=rows)

def ocean_msl():
    data,info=read('https://api.tidesandcurrents.noaa.gov/api/prod/datagetter',
        dict(product='monthly_mean',station='9414290',begin_date='20230101',end_date='20231231',
             units='metric',datum='MSL',time_zone='gmt',format='json',application='CORTEX'))
    assert data['metadata']['id']=='9414290' and data['metadata']['name']=='San Francisco'
    assert len(data['data'])==12
    rows=[]
    for i,r in enumerate(data['data'],1):
        assert r['year']=='2023' and int(r['month'])==i
        msl=float(r['MSL'])
        assert -2.0<msl<2.0 and math.isfinite(msl)
        qa='observed (inferred=0)' if r['inferred']=='0' else f"inferred={r['inferred']}"
        rows.append([f"2023-{i:02d}",msl,qa])
    temp=ocean_temp()
    return dict(**info,provider='NOAA CO-OPS',location='San Francisco station 9414290',
        metric='Monthly MSL departure',units='m rel. MSL (1983-2001)',rows=rows,
        context=dict(label='Secondary local coastal context (Monterey station 9413450 water temperature)',
                     provider=temp['provider'],location=temp['location'],metric=temp['metric'],
                     units=temp['units'],url=temp['url'],sha256=temp['sha256'],
                     retrieved_at=temp['retrieved_at'],rows=temp['rows']))

def ocean_temp():
    data,info=read('https://api.tidesandcurrents.noaa.gov/api/prod/datagetter',
        dict(product='water_temperature',station='9413450',begin_date='20240118 00:00',end_date='20240118 00:12',
             units='metric',time_zone='gmt',format='json',application='CORTEX'))
    assert data['metadata']['id']=='9413450' and data['metadata']['name']=='Monterey'
    assert len(data['data'])==3
    rows=[]
    for i,r in enumerate(data['data']):
        assert r['t']=='2024-01-18 00:'+str(i*6).zfill(2) and r['f']=='0,0,0'
        v=float(r['v'])
        assert -5<=v<=45
        rows.append([r['t'],v])
    return dict(**info,provider='NOAA CO-OPS',location='Monterey station 9413450',metric='Water temperature',units='C',rows=rows)

def water_opera():
    cmr,cmr_info=read('https://cmr.earthdata.nasa.gov/search/granules.json',
        dict(short_name='OPERA_L3_DSWX-HLS_V1',bounding_box='79.1,21.1,79.9,21.6',
             temporal='2024-01-01T00:00:00Z,2024-01-15T23:59:59Z',sort_key='start_date',page_size=20),limit=524288)
    wanted={'OPERA_L3_DSWx-HLS_T44QLJ_20240103T051219Z_20240110T003307Z_S2B_30_v1.0',
            'OPERA_L3_DSWx-HLS_T44QLJ_20240108T051211Z_20240112T195453Z_S2A_30_v1.0',
            'OPERA_L3_DSWx-HLS_T44QLJ_20240113T051159Z_20240115T150045Z_S2B_30_v1.0'}
    rows=[]
    browse_hashes={}
    for e in cmr['feed']['entry']:
        gid=e.get('producer_granule_id')
        if gid not in wanted:continue
        b_urls=[l['href'] for l in e.get('links',[]) if l.get('href','').startswith('https://') and l.get('href','').endswith('_BROWSE.png')]
        assert len(b_urls)==1
        png,pinfo=read(b_urls[0],kind='png',limit=262144)
        w,h=struct.unpack('>II',png[16:24])
        assert (w,h)==(1024,1024)
        pos=8;idat=bytearray()
        while pos<len(png):
            ln,ctype=struct.unpack('>I4s',png[pos:pos+8])
            if ctype==b'IDAT':idat.extend(png[pos+8:pos+8+ln])
            pos+=12+ln
        raw_img=zlib.decompress(bytes(idat))
        c={}
        for y in range(1024):
            for px in raw_img[y*1025+1:(y+1)*1025]:c[px]=c.get(px,0)+1
        open_px=c.get(1,0);part_px=c.get(2,0);fill_px=c.get(255,0);cloud_px=c.get(253,0)
        assert open_px+part_px>0 and fill_px<100
        pct=round((open_px+part_px)*100.0/1048576,2)
        cc=float(e['cloud_cover'])
        qa=f'cloud {cc:g}% · fill {fill_px} px · browse sha256 {pinfo["sha256"][:10]}'
        rows.append([e['time_start'][:16].replace('T',' '),pct,qa])
        browse_hashes[gid]=dict(url=b_urls[0],sha256=pinfo['sha256'],open_water_px=open_px,partial_water_px=part_px,cloud_px=cloud_px,fill_px=fill_px)
    assert len(rows)==3
    rows.sort(key=lambda r:r[0])
    wet=power('GWETTOP','20240801',5,'1',(0,1),community='AG')
    return dict(**cmr_info,provider='NASA PO.DAAC / OPERA',location='Nagpur East T44QLJ · 20.744–21.745 N, 79.019–80.086 E',
        metric='DSWx-HLS surface water fraction (1024x1024 browse)',product='OPERA_L3_DSWX-HLS_V1',
        sources=['S2A','S2B'],units='% browse px (open+partial)',rows=rows,granules=browse_hashes,
        context=dict(label='Secondary hydrological context (MERRA-2 0-5 cm soil wetness — NOT reservoir extent)',
                     provider=wet['provider'],location=wet['location'],metric=wet['metric'],
                     units=wet['units'],url=wet['url'],sha256=wet['sha256'],
                     retrieved_at=wet['retrieved_at'],rows=wet['rows']))

def glacier():
    snow=power('SNODP','20240201',7,'cm',(0,2000),lon=79.08,lat=30.91,location='Gangotri · 30.9100 N, 79.0800 E')
    t2m=power('T2M','20240201',7,'C',(-80,40),lon=79.08,lat=30.91,location='Gangotri · 30.9100 N, 79.0800 E')
    cmr,cmr_info=read('https://cmr.earthdata.nasa.gov/search/granules.json',
        dict(short_name='MOD10A1',version='61',bounding_box='78.8,30.7,79.4,31.1',
             temporal='2024-02-01T00:00:00Z,2024-02-07T23:59:59Z',page_size=10),limit=524288)
    by_day={e['time_start'][:10]:e for e in cmr['feed']['entry']}
    rows=[]
    for (day,sd),(_,temp) in zip(snow['rows'],t2m['rows']):
        g=by_day.get(day)
        qa=f"{g['producer_granule_id']} · {g.get('day_night_flag','DAY')}" if g else 'MOD10A1 granule unavailable'
        rows.append([day,sd,f'{temp:.2f} °C · {qa}'])
    return dict(url=snow['url'],sha256=snow['sha256'],retrieved_at=snow['retrieved_at'],
        provider='NASA POWER + NSIDC CMR',location='Gangotri · 30.9100 N, 79.0800 E',
        metric='SNODP + MOD10A1 provenance',product='v2.10.6 + MOD10A1.061',
        sources=['MERRA2','MODIS-Terra'],units='cm',rows=rows,
        context=dict(label='Paired MOD10A1 CMR catalog query',url=cmr_info['url'],sha256=cmr_info['sha256'],
                     retrieved_at=cmr_info['retrieved_at'],t2m_sha256=t2m['sha256']))

def urban_worldcover():
    rows=[]
    details={}
    first_info=None
    for yr,ver in [('2020','v100'),('2021','v200')]:
        item=f'ESA_WorldCover_10m_{yr}_{ver}_N21E078'
        stats,info=read('https://planetarycomputer.microsoft.com/api/data/v1/item/statistics',
            dict(collection='esa-worldcover',item=item,assets='map',categorical='true'),limit=131072)
        if first_info is None:first_info=info
        b1=stats['map_b1']
        counts,codes=b1['histogram']
        by_code=dict(zip(codes,counts))
        total=int(b1['valid_pixels'])
        assert total==1048576 and float(b1['valid_percent'])==100.0
        built=int(by_code.get(50,0))
        pct=round(built*100.0/total,3)
        qa=f'{ver} · 100% valid ({total:,} overview px) · crop {by_code.get(40,0):,} · tree {by_code.get(10,0):,} · water {by_code.get(80,0):,}'
        rows.append([yr,pct,qa])
        details[yr]=dict(item=item,url=info['url'],sha256=info['sha256'],retrieved_at=info['retrieved_at'],
                         built_px=built,cropland_px=int(by_code.get(40,0)),tree_px=int(by_code.get(10,0)),
                         grass_px=int(by_code.get(30,0)),water_px=int(by_code.get(80,0)),total_px=total)
    mcd,mcd_info=read('https://cmr.earthdata.nasa.gov/search/granules.json',
        dict(short_name='MCD12Q1',version='061',bounding_box='78.9,21.0,79.3,21.3',sort_key='-start_date',page_size=2),limit=262144)
    latest=mcd['feed']['entry'][0]
    return dict(**first_info,provider='ESA WorldCover / Planetary Computer',
        location='Tile N21E078 (Nagpur) · 78–81 E, 21–24 N',
        metric='Built-up class 50 fraction (1024x1024 overview)',product='v100 (2020) / v200 (2021)',
        sources=['Sentinel-1','Sentinel-2'],units='% overview px',rows=rows,details=details,
        context=dict(label='Paired NASA LPCLOUD MCD12Q1 v061 annual land-cover granule',
                     granule_id=latest['producer_granule_id'],time_start=latest['time_start'],
                     url=mcd_info['url'],sha256=mcd_info['sha256'],retrieved_at=mcd_info['retrieved_at']))

def capture_batch(mode):
    if mode=='batch2':
        return {
            '08-water':water_opera(),
            '09-landslide':power('PRECTOTCORR','20240720',5,'mm/day',(0,3000),lon=73.6825,lat=18.2450,location='Western Ghats · 18.2450 N, 73.6825 E'),
            '13-glacier':glacier(),
            '16-ocean':ocean_msl(),
            '20-urban-growth':urban_worldcover(),
        }
    return {
        '02-agriculture':power('T2M','20240807',1,'C',(-100,80),True),
        '03-flood':power('PRECTOTCORR','20240715',7,'mm/day',(0,3000)),
        '04-coastal':coastal(),
        '05-urban-heat':power('TS','20240504',3,'C',(-100,100)),
        '06-air-quality':power('AOD_55','20251104',3,'dimensionless',(0,10)),
        '08-water':water_opera(),
        '09-landslide':power('PRECTOTCORR','20240720',5,'mm/day',(0,3000),lon=73.6825,lat=18.2450,location='Western Ghats · 18.2450 N, 73.6825 E'),
        '13-glacier':glacier(),
        '15-dust':power('AOD_55','20240504',3,'dimensionless',(0,10),lon=70.9083,lat=26.9157,location='Jaisalmer · 26.9157 N, 70.9083 E'),
        '16-ocean':ocean_msl(),
        '17-solar':power('ALLSKY_SFC_SW_DWN','20240504',3,'kW-hr/m^2/day',(0,15),lon=71.915,lat=27.539,location='Bhadla · 27.5390 N, 71.9150 E'),
        '20-urban-growth':urban_worldcover(),
    }

if __name__=='__main__':
    if not __debug__:raise RuntimeError('validation required')
    mode=sys.argv[2] if len(sys.argv)>2 else 'all'
    data=capture_batch(mode)
    with Path(sys.argv[1]).open('x',encoding='utf8') as f:json.dump(data,f,indent=2)
    for k,v in data.items():print(k,v['rows'][0],v['retrieved_at'])
