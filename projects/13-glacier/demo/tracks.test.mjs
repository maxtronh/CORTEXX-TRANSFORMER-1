import test from 'node:test';
import assert from 'node:assert/strict';
import {preview} from './dev.mjs';
import {handler} from '../../../supabase/functions/p13-glacier/handler.mjs';
import {compare,summarize,outside} from '../../../supabase/functions/p13-glacier/tracks.mjs';
import {read} from '../../../supabase/functions/p13-glacier/contract.mjs';
const server=preview();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
test.after(()=>server.close());
const url='http://127.0.0.1:'+server.address().port+'/api/p13-glacier';
test('catalog and strict GET',async()=>{
  assert.deepEqual((await read(await fetch(url),null)).pairs,['adequate','sparse']);
  for(const q of ['x=1','pair=adequate&pair=sparse','pair=sparse&x=1','pair='+'x'.repeat(80)])
    assert.equal((await fetch(url+'?'+q)).status,400);
  assert.equal((await fetch(url+'?pair=unknown')).status,404);
  assert.equal((await fetch(url,{method:'POST'})).status,405);
});
for(const id of ['adequate','sparse'])test(id+' HTTP',async()=>{
  const d=await read(await fetch(url+'?pair='+id),id),r=d.observations;
  assert.equal(r.length,9);
  assert.equal(new Set(r.map(t=>t.name)).size,9);
  assert.ok(r.slice(0,4).every(t=>t.correctedM===null&&t.sigmaM===null));
  if(id==='adequate'){
    assert.equal(d.controlCount,4);
    assert.equal(d.offsetM,1);
    assert.deepEqual(r.map(t=>t.rawDelta),[.8,1,1.2,1,-2.8,-1.2,-.1,1.5,null]);
    assert.deepEqual(r.slice(4).map(t=>t.correctedM),[-3.8,-2.2,-1.1,.5,null]);
    for(let i=4;i<8;i++){
      assert.ok(Math.abs(1.96*r[i].sigmaM-(i%2?1.5710595:1.4302629))<1e-6);
      assert.ok(r[i].interpretation.startsWith(i<6?'outside':'within'));
    }
    assert.equal(r[8].interpretation,'missing later sample');
  }else{
    assert.equal(d.controlCount,2);
    assert.equal(d.offsetM,null);
    assert.ok(r.every(t=>t.correctedM===null&&t.sigmaM===null));
    assert.deepEqual(r.filter(t=>t.interpretation==='missing later sample').map(t=>t.name),['C2','C3','I4']);
    assert.equal(r[4].interpretation,'insufficient offset controls');
  }
});
test('strict boundary, zero and median',()=>{
  assert.equal(outside(-1.96,1),false);
  assert.equal(outside(1.9600001,1),true);
  assert.equal(outside(0,0),false);
  const {start,end,observations:r}=compare('adequate');
  const shift=(i,v)=>{r[i].rawDelta=v;r[i].laterM=v===null?null:r[i].earlierM+v;};
  shift(0,0);shift(1,0);shift(2,2);shift(3,4);
  const calc=()=>summarize('adequate',start,end,r);
  assert.equal(calc().offsetM,1);
  shift(3,null);shift(4,0);
  assert.equal(calc().offsetM,0);
  assert.equal(calc().observations[4].correctedM,0);
});
test('inconsistent samples, dates, sigma and payloads',async()=>{
  for(const mutate of [r=>r.name='C2',r=>r.kind='ice',r=>r.x=NaN,r=>r.relativeM=1e8,
    r=>r.rawDelta=null,r=>r.laterM=null,r=>r.laterM++,r=>r.earlierSigmaM=-1,r=>r.laterSigmaM=Infinity]){
    const d=compare('adequate');mutate(d.observations[0]);
    assert.throws(()=>summarize(d.id,d.start,d.end,d.observations));
    await assert.rejects(read(Response.json(d),d.id));
  }
  const d=compare('adequate');
  assert.throws(()=>summarize(d.id,d.end,d.start,d.observations));
  d.offsetM=0;
  await assert.rejects(read(Response.json(d),d.id));
  await assert.rejects(read(Response.json('x'.repeat(9000)),d.id));
});
test('both tiers reject missing and anonymous users',async()=>{
  for(const proxy of [true,false])for(const user of [null,{id:'x'},{id:'x',is_anonymous:true}])
    assert.equal((await handler(()=>({user}),proxy)(new Request(url))).status,401);
});
