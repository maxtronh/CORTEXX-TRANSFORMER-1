import test from 'node:test';
import assert from 'node:assert/strict';
import {preview} from './dev.mjs';
import {handler} from '../../../supabase/functions/p08-water/handler.mjs';
import {sample,read} from '../../../supabase/functions/p08-water/contract.mjs';
const dates=['2025-06-10','2025-07-10','2025-08-10'];
const [a,b,c]=dates;
const server=preview();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
test.after(()=>server.close());
const url='http://127.0.0.1:'+server.address().port+'/api/p08-water';
test('catalog and invalid requests',async()=>{
  assert.deepEqual((await read(await fetch(url),null)).dates,dates);
  for(const q of ['x=1','earlier='+a,'earlier='+a+'&later='+a,'earlier='+c+'&later='+a,
    'earlier='+a+'&later='+b+'&later='+c,'earlier='+a+'&later='+b+'&x=1'])
    assert.equal((await fetch(url+'?'+q)).status,400);
  assert.equal((await fetch(url+'?earlier=x&later='+b)).status,404);
  assert.equal((await fetch(url,{method:'POST'})).status,405);
});
for(const [x,y,g,l,n,v] of [[a,b,5,0,5,56],[a,c,2,2,0,51],[b,c,0,4,-4,51]]){
  test(x+' to '+y+' via HTTP',async()=>{
    const res=await fetch(url+'?earlier='+x+'&later='+y);
    assert.match(res.headers.get('cache-control'),/no-store/);
    const d=await read(res,[x,y]);
    for(const scene of [d.earlier,d.later]){
      const w=[14,19,12][dates.indexOf(scene.date)],u=scene.date===c?5:0;
      assert.equal(new Set(scene.cells.map(t=>t.x+','+t.y)).size,56);
      assert.equal(scene.cells.filter(t=>t.classification==='water').length,w);
      assert.equal(scene.cells.filter(t=>t.classification==='unknown').length,u);
      assert.equal(scene.quality.validCells,56-u);
      assert.deepEqual(scene.possibleWaterM2,[w*10000,(w+u)*10000]);
    }
    assert.deepEqual(Object.values(d.change),[g,l,n,v,56-v].map(i=>i*10000));
  });
}
test('strict grid, missing vs zero, metadata and size',async()=>{
  for(const mutate of [d=>d.units='km',d=>delete d.source,d=>d.earlier.cells.pop(),
    d=>d.later.cells[1]=d.later.cells[0],d=>d.transitions[0].state='gain',
    d=>d.change.lostM2=null,d=>d.change.commonValidAreaM2=0,d=>d.extra='x'.repeat(17000)]){
    const d=sample([a,b]);mutate(d);
    await assert.rejects(read(Response.json(d),[a,b]));
  }
});
test('both tiers reject missing or anonymous user',async()=>{
  for(const proxy of [true,false])for(const user of [null,{id:'x'},{id:'x',is_anonymous:true}])
    assert.equal((await handler(()=>({user}),proxy)(new Request(url))).status,401);
});
