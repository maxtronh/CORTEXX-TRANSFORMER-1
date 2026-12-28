"""Local read-only mission review. Never exposes authenticated workspace or DB."""
import sys
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, JSONResponse
import uvicorn
HERE=Path(__file__).resolve().parent
PROTECTED=HERE.parent/'protected'
sys.path.insert(0,str(PROTECTED))
import sources
app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
@app.middleware("http")
async def protect(request,call_next):
    if request.url.hostname not in ('127.0.0.1','localhost'):
        return JSONResponse({'error':'local only'},status_code=403)
    response=await call_next(request)
    response.headers['Cache-Control']='no-store'
    response.headers['X-Content-Type-Options']='nosniff'
    response.headers['Referrer-Policy']='no-referrer'
    return response
@app.get('/')
def home(): return FileResponse(HERE/'index.html')
@app.get('/asset/{name}')
def asset(name:str):
    files={'app.js':HERE/'app.js','style.css':HERE/'style.css','viewer3d.js':PROTECTED/'viewer3d.js',
        'maplibre-gl.mjs':HERE/'package/dist/maplibre-gl.mjs',
        'maplibre-gl-shared.mjs':HERE/'package/dist/maplibre-gl-shared.mjs',
        'maplibre-gl-worker.mjs':HERE/'package/dist/maplibre-gl-worker.mjs',
        'maplibre-gl.css':HERE/'package/dist/maplibre-gl.css'}
    if name not in files: raise HTTPException(404)
    kind='text/javascript' if name.endswith(('.js','.mjs')) else 'text/css'
    return FileResponse(files[name],media_type=kind)
@app.get('/api/mission')
def mission():
    # Only validated public archived source extracts; no stored session, key or DB access.
    a=sources.archive()
    return {'catalog':a['catalog'],'items':a['items'],'checked':a['checked'],'mode':'local archive and fixture review only'}
@app.get('/api/terrain')
def terrain():
    return sources.terrain_grid()
if __name__=='__main__':
    uvicorn.run(app,host='127.0.0.1',port=8048,access_log=False,log_level='warning')
