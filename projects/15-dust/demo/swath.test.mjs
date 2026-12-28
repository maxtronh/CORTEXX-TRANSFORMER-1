import test from 'node:test';
import assert from 'node:assert/strict';
import {preview} from './dev.mjs';
import {handler} from '../../../supabase/functions/p15-dust/handler.mjs';
import {compare,diagnostic} from '../../../supabase/functions/p15-dust/swath.mjs';
import {read} from '../../../supabase/functions/p15-dust/contract.mjs';
const server=preview();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
test.after(()=>server.close());
const url='http://127.0.0.1:'+server.address().port+'/api/p15-dust';
test('catalog and strict query',async()=>{
  assert.deepEqual((await read(await fetch(url),null)).frames.map(f=>f.id),['a','b','c']);
  for(const q of ['x=1','earlier=a','later=b','earlier=a&later=a','earlier=b&later=a',
    'earlier=a&later=x','earlier=a&later=b&x=1','earlier=a&earlier=b&later=c'])
    assert.equal((await fetch(url+'?'+q)).status,400);
  assert.equal((await fetch(url,{method:'POST'})).status,405);
});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6);
for(const [x,y] of [['a','b'],['a','c'],['b','c']])test(x+' to '+y+' HTTP',async()=>{
  const d=await read(await fetch(url+'?earlier='+x+'&later='+y),[x,y]);
  assert.equal(d.sharedCount,y==='b'?29:12);
  for(const f of [d.first,d.second]){
    assert.equal(new Set(f.pixels.map(p=>p.x+','+p.y)).size,35);
    assert.equal(f.pixels.filter(p=>p.aod!==null).length,f.id==='c'?13:32);
  }
  if(y==='c'){
    assert.deepEqual([d.earlierCentroid,d.laterCentroid,d.shift,d.second.wind],[null,null,null,null]);
  }else{
    near(d.earlierCentroid.eastKm,15.9815373);near(d.earlierCentroid.northKm,-24.9792766);
    near(d.laterCentroid.eastKm,38.7060633);near(d.laterCentroid.northKm,-19.6726714);
    near(d.shift.eastKm,22.724526);near(d.shift.northKm,5.306605);
  }
});
test('18 vs 17, signed wind independent, zero, null and no positive weight',()=>{
  const {first:a,second:b}=compare('a','b');
  const calc=()=>diagnostic(a,b);
  for(const f of [a,b])f.pixels.forEach((p,i)=>p.aod=i<18?.3:null);
  a.pixels[0].aod=0;
  assert.equal(calc().sharedCount,18);
  const shift=calc().shift;
  assert.ok(shift);
  a.wind.east=-12;
  assert.deepEqual(calc().shift,shift);
  a.pixels[0].aod=null;
  assert.equal(calc().sharedCount,17);
  assert.equal(calc().shift,null);
  for(const f of [a,b])f.pixels.forEach(p=>p.aod=.12);
  const d=calc();
  assert.deepEqual([d.earlierCentroid,d.laterCentroid,d.shift],[null,null,null]);
});
test('invalid cells, times, bounds and incompatible results',async()=>{
  for(const mutate of [f=>f.pixels.pop(),f=>f.pixels[1]=f.pixels[0],f=>f.utc='bad',
    f=>f.pixels[1].aod=-1,f=>f.pixels[1].aod=Infinity,f=>f.wind.east=1e10]){
    const d=compare('a','b');mutate(d.first);
    assert.throws(()=>diagnostic(d.first,d.second));
    await assert.rejects(read(Response.json(d),['a','b']));
  }
  for(const mutate of [d=>d.sharedCount++,d=>d.shift.eastKm++,d=>d.extra='x'.repeat(9000)]){
    const d=compare('a','b');mutate(d);
    await assert.rejects(read(Response.json(d),['a','b']));
  }
});
test('both tiers reject missing and anonymous users',async()=>{
  for(const proxy of [true,false])for(const user of [null,{id:'x'},{id:'x',is_anonymous:true}])
    assert.equal((await handler(()=>({user}),proxy)(new Request(url))).status,401);
});
