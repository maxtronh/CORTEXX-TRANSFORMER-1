import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {preview} from '../fixture.mjs';

const source=readFileSync(new URL('../static/app.js',import.meta.url),'utf8');
const flush=()=>new Promise(r=>setImmediate(r));
class Element extends EventTarget {
  children=[];
  append(node){this.children.push(node);}
  replaceChildren(){this.children=[];}
  remove(){}
  toDataURL(){return 'data:';}
}
function setup(t,synthetic=false){
  t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.UTC(2025,0,1)});
  const window=new EventTarget(), document=new EventTarget(), nodes={};
  const el=id=>nodes[id]??=new Element();
  el('start').value='2024-08-01';el('end').value='2024-08-03';
  Object.assign(document,{getElementById:el,createElement:()=>new Element(),
    createDocumentFragment:()=>new Element(),head:new Element(),
    documentElement:{dataset:synthetic?{preview:'synthetic'}:{}}});
  const tiles=[],views=[],calls=[];
  let hold=false,late;
  const fetch=async(path,opts)=>{
    calls.push({path,signal:opts.signal});
    const result=await preview(new Request('https://fixture.invalid'+path.replace('/api/p02-agriculture','')));
    const data=await result.json();
    data.synthetic=synthetic;
    if(hold)return new Promise(resolve=>{late=()=>resolve(Response.json(data));});
    return Response.json(data);
  };
  window.Cesium={
    Rectangle:{fromDegrees:()=>({})},EllipsoidTerrainProvider:class{},Credit:class{},
    Cartesian3:{fromDegrees:()=>({})},Color:{},SingleTileImageryProvider:{
      fromUrl:url=>url==='data:'?{}:new Promise((resolve,reject)=>tiles.push({resolve,reject}))
    },
    Viewer:class{
      constructor(){views.push(this);}
      canvas=new Element();
      scene={requestRender(){},renderError:{addEventListener:fn=>{this.fail=fn;}}};
      camera={setView(){}};
      entities={add(){}};
      imageryLayers={addImageryProvider(){}};
      isDestroyed(){return !!this.dead;}
      destroy(){assert.ok(!this.dead);this.dead=true;}
    }
  };
  runInNewContext(source,{window,document,fetch,Event,Date,AbortController,URLSearchParams,
    setTimeout,clearTimeout,queueMicrotask});
  return {el,tiles,views,calls,hold:()=>{hold=true;},late:()=>late(),
    session:ms=>{synthetic=false;return window.dispatchEvent(new CustomEvent('cortex:session',{
      detail:ms===null?null:{expiresAtMs:Date.now()+ms}}));},
    submit:()=>el('weather').dispatchEvent(new Event('submit')),
    retry:()=>el('retry-map').dispatchEvent(new Event('click'))};
}
test('hosted boot is closed without expiry, renewal replaces timer and expiry clears loaded rows',async t=>{
  const x=setup(t);
  x.session(-1);x.submit();assert.equal(x.calls.length,0);
  x.session(1000);await flush();
  t.mock.timers.tick(500);x.session(2000);await flush();
  x.submit();await flush();
  t.mock.timers.tick(1999);
  assert.equal(x.el('rows').children.length,1);
  t.mock.timers.tick(1);
  assert.equal(x.el('rows').children.length,0);
  assert.equal(x.el('load').disabled,true);
  assert.ok(x.views.every(v=>v.dead));
  assert.match(x.el('status').textContent,/expired/);
});
test('timed expiry aborts delayed weather and discards its late result',async t=>{
  const x=setup(t);x.session(1000);await flush();
  x.hold();x.submit();await flush();
  t.mock.timers.tick(1000);
  assert.equal(x.calls.at(-1).signal.aborted,true);
  x.late();await flush();
  assert.equal(x.el('rows').children.length,0);
  assert.match(x.el('status').textContent,/expired/);
});
test('demo to hosted, failed imagery retry, stale tile and renderer recovery',async t=>{
  const x=setup(t,true);await flush();
  assert.match(x.el('map-status').textContent,/offline demo/);
  x.session(60000);await flush();
  assert.ok(x.views[0].dead);
  x.tiles[0].reject(Error());await flush();
  assert.equal(x.el('retry-map').hidden,false);
  x.retry();assert.ok(x.views[1].dead);
  x.views[2].fail();await flush();
  assert.equal(x.el('flat').hidden,false);
  x.retry();x.tiles[2].resolve({});await flush();
  assert.match(x.el('map-status').textContent,/1 August 2024/);
  x.tiles[1].reject(Error());x.views[2].fail();await flush();
  assert.match(x.el('map-status').textContent,/1 August 2024/);
  assert.equal(x.el('retry-map').hidden,true);
  x.session(null);
  assert.ok(x.views.every(v=>v.dead));
});
