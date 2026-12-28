import test from 'node:test';
import assert from 'node:assert/strict';
import {preview} from './dev.mjs';
import {handler} from '../../../supabase/functions/p09-landslide/handler.mjs';
import {screen,slope,classify} from '../../../supabase/functions/p09-landslide/screen.mjs';
import {read} from '../../../supabase/functions/p09-landslide/contract.mjs';
const server=preview();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
test.after(()=>server.close());
const url='http://127.0.0.1:'+server.address().port+'/api/p09-landslide';
test('catalog, query and method',async()=>{
  assert.deepEqual((await read(await fetch(url),null)).cases,['dry-demo','wet-demo','gapped-demo']);
  for(const q of ['x=1','scenario=dry-demo&scenario=wet-demo','scenario=dry-demo&x=1','scenario='+'x'.repeat(80)])
    assert.equal((await fetch(url+'?'+q)).status,400);
  assert.equal((await fetch(url+'?scenario=unknown')).status,404);
  assert.equal((await fetch(url,{method:'POST'})).status,405);
});
for(const [id,counts] of [['dry-demo',[0,34,0,11,4]],['wet-demo',[25,9,1,10,4]],['gapped-demo',[14,5,1,1,28]]]){
  test(id+' HTTP',async()=>{
    const d=await read(await fetch(url+'?scenario='+id),id);
    assert.deepEqual(Object.values(d.counts),counts);
    assert.equal(d.vertices.length,8);
    assert.ok(d.vertices.every(r=>r.length===8));
    assert.equal(d.vertices[2][6],null);
    assert.equal(d.tiles.length,49);
    assert.deepEqual(d.tiles.filter(t=>t.missingTerrain).map(t=>[t.x,t.y]),[[5,1],[6,1],[5,2],[6,2]]);
    assert.equal(d.tiles.filter(t=>t.missingRain).length,id==='gapped-demo'?24:0);
  });
}
test('planar surfaces, equality and missing vs zero',()=>{
  assert.equal(slope(0,0,0,0),0);
  assert.equal(slope(0,60,80,140),45);
  assert.equal(slope(null,0,0,0),null);
  assert.equal(classify(24,90),'both');
  assert.equal(classify(0,0),'neither');
  assert.equal(classify(24,null),'unassessed');
  assert.throws(()=>slope(Infinity,0,0,0));
  assert.throws(()=>classify(0,-1));
});
test('copies, malformed, incompatible and oversize',async()=>{
  const id='wet-demo',d=screen(id);
  d.vertices[0][0]=0;
  assert.notEqual(screen(id).vertices[0][0],0);
  for(const mutate of [x=>x.tiles.pop(),x=>x.tiles[0].slopeDeg=90,x=>x.tiles[0].rainfallMm=null,
    x=>x.counts.both++,x=>x.vertices[2][6]=0,x=>x.id='dry-demo',x=>x.source='x'.repeat(17000)]){
    const x=screen(id);mutate(x);
    await assert.rejects(read(Response.json(x),id));
  }
});
test('both tiers reject missing or anonymous user',async()=>{
  for(const proxy of [true,false])for(const user of [null,{id:'x'},{id:'x',is_anonymous:true}])
    assert.equal((await handler(()=>({user}),proxy)(new Request(url))).status,401);
});
