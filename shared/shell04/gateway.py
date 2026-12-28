import html, json, re, subprocess, os
from fastapi import Request, Response
from wildfire_intelligence.api import app
from serve import ROOT, HERE

index = ROOT/'CORTEXX_TRANSFORMERS_Diagrams_and_Workflows/PROJECT_DIAGRAMS_INDEX.md'
entries = re.findall(r'^- \[(\d\d) — ([^]]+)\]\(projects/([a-z0-9-]+)/', index.read_text(encoding='utf8'), re.M)
assert [i for i,_,_ in entries] == [f'{i:02}' for i in range(1,21)]
assert len(set(n for _,n,_ in entries)) == 20 and all(s.startswith(i+'-') for i,_,s in entries)
slugs = [s for _,_,s in entries]
assert slugs == ['01-wildfire','02-agriculture','03-flood','04-coastal','05-urban-heat','06-air-quality','07-neo','08-water','09-landslide','10-space-life-science','11-methane','12-marine-ecosystem','13-glacier','14-coral-reef','15-dust','16-ocean','17-solar','18-subsidence','19-forest-carbon','20-urban-growth']
def module(slug):
    return {'10-space-life-science':'10-space-telemetry','12-marine-ecosystem':'12-marine','14-coral-reef':'14-reef'}.get(slug,slug)

base = '/platform/projects'
headers = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
           'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}

def reply(body='',kind='text/plain',status=200):
    return Response(body,status,media_type=kind,headers=headers)

def sidebar(current):
    items = []
    for i,n,s in entries:
        label = i+' · '+html.escape(n)
        if s=='10-space-life-science':
            label+=' · Empty rack telemetry only'
        active = ' aria-current="page"' if s==current else ''
        item = f'<a href="{base}/{s}"{active}>{label}</a>' if s in slugs else label+' · Pending'
        items.append('<li>'+item+'</li>')
    return ('<a class="skip" href="#workspace">Skip to content</a><nav aria-label="Projects">'
            '<a href="/platform/projects">CORTEX / NASA 20X</a><ul>'+''.join(items)+'</ul></nav>'
            '<div id="workspace" tabindex="-1"><header>Local synthetic preview · Historical and live data unavailable</header>')

assets = {'session.js':HERE/'session.js','shell.css':HERE/'shell.css'}
pages = {'':'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CORTEX</title></head><body><main><h1>Earth and space projects</h1><p>Choose a preview in the project menu. Twenty synthetic modules are available for review.</p></main></body></html>'}
for slug,files in zip(slugs,[['wildfire-live.js','india.js'],['app.css','app.js'],['view.mjs','contract.mjs'],['map.mjs','contract.mjs'],
        ['heat-map.mjs','heat-contract.mjs'],['view.mjs','contract.mjs'],
        ['viewer.mjs','contract.mjs','geometry.mjs'],['view.mjs','contract.mjs','extent.mjs'],
        *[['view.mjs','contract.mjs',model+'.mjs'] for model in ('screen','telemetry','column','marine','tracks','heat','swath','level','solar','los','forest','growth')]]):
    folder = ROOT/'projects'/slug/'static'
    if slug==slugs[0]:
        folder = folder.parent/'src/wildfire_intelligence/static'
    if slug==slugs[4]:
        folder=folder.parent/'src/urban_heat_intelligence/static'
    elif slug in slugs[5:]:
        folder=folder.parent/('orbit-demo' if slug==slugs[6] else 'telemetry-demo' if slug==slugs[9] else 'demo')
    prefix = base+'/'+slug+'/assets/'
    page = (HERE/'india.html' if slug==slugs[0] else folder/('heat-map.html' if slug==slugs[4] else 'index.html')).read_text(encoding='utf8')
    page = re.sub('<link [^>]*cesium[^>]*>', '', page)
    page = re.sub(r'<a href="https://worldview[^"]*">[^<]*</a>', 'Satellite imagery disabled in this preview.',page)
    if slug=='17-solar':
        files.append('display.mjs')
    for file in files:
        path = folder/file
        if file in ('contract.mjs','geometry.mjs','extent.mjs','screen.mjs','telemetry.mjs','column.mjs','marine.mjs','tracks.mjs','heat.mjs','swath.mjs','level.mjs','solar.mjs','los.mjs','forest.mjs','growth.mjs'):
            path = ROOT/'supabase/functions'/('p'+module(slug))/file
        if file=='india.js':
            path = HERE/file
        assets[slug+'/assets/'+file] = path
        page = page.replace('"./'+file+'"','"'+prefix+file+'"').replace('"/static/'+file+'"','"'+prefix+file+'"').replace('"/'+file+'"','"'+prefix+file+'"')
    if slug==slugs[5]:
        page=page.replace('<meta charset','<head><meta charset',1).replace('<main>','</head><body><main>')+'</body></html>'
    if slug in slugs[6:]:
        page=page.replace('<body>','<body><main>').replace('</body>','</main></body>')
    mode={slugs[6]:'data-local="sample"',slugs[7]:'data-preview="yes"'}.get(slug,'data-preview="synthetic"')
    if slug in slugs[8:]:
        mode='data-preview="yes"'
    pages[slug]=page.replace('<html ','<html data-shell="offline" '+mode+' ')

def render(slug):
    head = '<link href="/platform/projects/shell.css" rel="stylesheet"><script src="/platform/projects/session.js"></script>'
    return pages[slug].replace('</head>',head+'</head>').replace('<body>','<body>'+sidebar(slug)).replace('</body>','</div></body>')

routes = dict(zip(slugs,[['india'],['presets','weather'],['events','extent'],['scenes','comparison'],['map'],['day'],['sample'],['extent'],['scenario'],['comparison'],['scene'],['month'],['pair'],['week'],['frames'],['series'],['window'],['track'],['stratum'],['change']]))
def dispatch(path,query):
    if path in pages and not query:
        return reply(render(path),'text/html')
    if path in assets and not query:
        code = assets[path].read_text(encoding='utf8')
        slug = path.split('/')[0]
        if slug in slugs:
            dest=base+'/'+slug+'/api/'
            if slug in slugs[5:]:
                code=code.replace('/api/p'+module(slug),dest+routes[slug][0])
            else:
                code=code.replace('/api/p'+slug+'/',dest)
        if path.endswith('/heat-map.mjs'):
            code=code.replace(' cells with values.', ' exported cells with values. Full grid coverage unavailable.')
        if path.endswith('/app.js'):
            code = code.replace('script.onload=start;document.head.append(script);','failure();')
        if path.endswith('/wildfire-live.js'):
            code=code.replace('throw errorFor(response.status)',"throw requestError('Local synthetic fixture unavailable.',true)")
            code=code.replace('NASA FIRMS request timed out.', 'Local fixture timed out.')
            code = code.replace('Checking NASA FIRMS', 'Loading synthetic sample')
            code = code.replace("'/api/v1/fires/live/' + encodeURIComponent(region), {method:'POST', signal}", "'/platform/projects/01-wildfire/api/india', {signal, redirect:'error'}")
        if path.endswith('/app.js') and 'document.head.append(script)' in code:
            return reply(status=503)
        if path.endswith('/wildfire-live.js') and '/api/v1/fires/live/' in code:
            return reply(status=503)
        return reply(code,'text/css' if path.endswith('.css') else 'text/javascript')
    slug,_,endpoint = path.partition('/api/')
    if endpoint not in routes.get(slug,[]):
        return reply(status=404)
    try:
        result = subprocess.run(['node',str(HERE/'fixture.mjs'),module(slug),endpoint,query],
                                capture_output=True,timeout=4,check=True,env={k:os.environ[k] for k in ('SystemRoot','PATH') if k in os.environ})
        status,body = json.loads(result.stdout)
        return reply(json.dumps(body,allow_nan=False),'application/json',status)
    except (ValueError,subprocess.SubprocessError,OSError):
        return reply(status=503)

# Register ahead of the inherited dashboard StaticFiles catchall.
legacy = app.router.routes.pop()
assert legacy.name=='dashboard'
@app.get(base,include_in_schema=False)
@app.get(base+'/{path:path}',include_in_schema=False)
def shell(request:Request,path:str=''):
    if request.url.path.endswith('/') or '//' in request.url.path:
        return reply(status=404)
    if request.scope['raw_path']!=request.url.path.encode() or len(request.url.query)>512:
        return reply(status=400)
    return dispatch(request.url.path[len(base):].removeprefix('/'),request.url.query)
app.router.routes.append(legacy)

