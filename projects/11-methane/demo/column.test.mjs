import test from 'node:test';
import assert from 'node:assert/strict';
import {preview} from './dev.mjs';
import {handler} from '../../../supabase/functions/p11-methane/handler.mjs';
import {analyze} from '../../../supabase/functions/p11-methane/column.mjs';
import {read} from '../../../supabase/functions/p11-methane/contract.mjs';
const server=preview();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
test.after(()=>server.close());
const url='http://127.0.0.1:'+server.address().port+'/api/p11-methane';
test('catalog and query bounds',async()=>{
  assert.deepEqual((await read(await fetch(url),null)).scenes,['contrast','sparse']);
  for(const q of ['x=1','scene=contrast&scene=sparse','scene=sparse&x=1','scene='+'x'.repeat(80)])
    assert.equal((await fetch(url+'?'+q)).status,400);
  assert.equal((await fetch(url+'?scene=unknown')).status,404);
  assert.equal((await fetch(url,{method:'POST'})).status,405);
});
for(const id of ['contrast','sparse'])test(id+' HTTP',async()=>{
  const d=await read(await fetch(url+'?scene='+id),id);
  assert.equal(d.unit,'ppb');
  assert.equal(d.tiles.length,35);
  for(const [k,t] of d.tiles.entries()){
    assert.deepEqual([t.k,t.x,t.y],[k,k%7,Math.floor(k/7)]);
    assert.equal(t.masked,t.columnPpb===null);
    assert.equal(t.deltaPpb,t.masked||id==='sparse'?null:t.columnPpb-1871);
  }
  if(id==='contrast'){
    assert.equal(d.validPixels,33);
    assert.deepEqual(d.tiles.filter(t=>t.masked).map(t=>t.k),[9,26]);
    assert.equal(d.backgroundPpb,1871);
    assert.equal(d.usableBackgroundCount,5);
    assert.equal(d.tiles.filter(t=>t.deltaPpb<0).length,7);
    assert.equal(d.tiles.filter(t=>t.deltaPpb===0).length,2);
    assert.equal(d.tiles[25].deltaPpb,22);
    assert.deepEqual(d.tiles.filter(t=>t.group==='G1').map(t=>t.k),[11,12,18,19,20,25]);
    assert.deepEqual(d.groups,[{id:'G1',pixels:6,peakDeltaPpb:57}]);
  }else{
    assert.equal(d.validPixels,28);
    assert.equal(d.usableBackgroundCount,3);
    assert.equal(d.backgroundPpb,null);
    assert.equal(d.tiles.filter(t=>t.columnPpb!==null).length,28);
    assert.ok(d.tiles.every(t=>t.group===null));
    assert.deepEqual(d.groups,[]);
  }
});
test('reject malformed metadata, grid, background and groups',async()=>{
  for(const mutate of [d=>d.unit='ppm',d=>d.tiles.pop(),d=>d.tiles[1]=d.tiles[0],
    d=>d.tiles[9].columnPpb=0,d=>d.tiles[0].columnPpb=1e100,d=>d.tiles[1].masked=0,
    d=>d.tiles[0].deltaPpb=null,d=>d.groups[0].pixels++,d=>d.backgroundPpb++,
    d=>d.backgroundSamplesPpb[0]=null,d=>d.extra='x'.repeat(9000)]){
    const d=analyze('contrast');mutate(d);
    await assert.rejects(read(Response.json(d),'contrast'));
  }
});
test('both tiers reject missing and anonymous users',async()=>{
  for(const proxy of [true,false])for(const user of [null,{id:'x'},{id:'x',is_anonymous:true}])
    assert.equal((await handler(()=>({user}),proxy)(new Request(url))).status,401);
});
