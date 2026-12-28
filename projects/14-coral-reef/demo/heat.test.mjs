import test from 'node:test';
import assert from 'node:assert/strict';
import {preview} from './dev.mjs';
import {handler} from '../../../supabase/functions/p14-reef/handler.mjs';
import {windowFor} from '../../../supabase/functions/p14-reef/heat.mjs';
import {read} from '../../../supabase/functions/p14-reef/contract.mjs';
const server=preview();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
test.after(()=>server.close());
const url='http://127.0.0.1:'+server.address().port+'/api/p14-reef';
const first='2025-07-07',second='2025-07-14';
test('strict catalog and queries',async()=>{
  assert.deepEqual((await read(await fetch(url),null)).windows,[first,second]);
  for(const q of ['x=1','end='+first+'&end='+second,'end='+second+'&x=1','end='+'x'.repeat(80)])
    assert.equal((await fetch(url+'?'+q)).status,400);
  assert.equal((await fetch(url+'?end=2025-07-08')).status,404);
  assert.equal((await fetch(url,{method:'POST'})).status,405);
});
for(const end of [first,second])test(end+' via HTTP',async()=>{
  const d=await read(await fetch(url+'?end='+end),end);
  assert.equal(d.schema,'p14-reef/thermal-context-v1');
  assert.equal(d.synthetic,true);
  assert.equal(d.dailyUnit,'\u00b0C');
  assert.equal(d.exposureUnit,'\u00b0C\u00b7days above fixture baseline');
  assert.deepEqual(d.entries.map(s=>s.id),['inner','rim','channel','slope']);
  assert.deepEqual(d.entries.map(s=>s.cumulativeExcess),end===first?[2.9,3,.6,.3]:[5.2,null,5.5,1.8]);
  for(const site of d.entries){
    const incomplete=end===second&&site.id==='rim';
    assert.equal(site.validDays,incomplete?6:7);
    assert.equal(site.daily.length,7);
    for(const [i,r] of site.daily.entries()){
      assert.equal(r.utcDate,new Date(Date.parse(end)-(6-i)*86400000).toISOString().slice(0,10));
      if(incomplete&&i===3)assert.deepEqual(r,{utcDate:'2025-07-11',sst:null,excess:null,qa:'masked'});
      else{
        assert.equal(r.qa,'fixture-valid');
        assert.ok(Math.abs(r.excess-Math.max(0,r.sst-site.baseline))<1e-10);
      }
    }
  }
  if(end===first)assert.deepEqual(d.entries[0].daily.slice(0,2).map(r=>r.excess),[0,0]);
});
test('invalid metadata, positions, QA, dates, counts, totals and size',async()=>{
  for(const mutate of [d=>d.synthetic=false,d=>d.dailyUnit='K',d=>d.entries.pop(),
    d=>d.entries[0]=d.entries[1],d=>d.entries[1].depth=1e100,d=>d.entries[0].x=null,
    d=>d.entries[1].daily[3].sst=0,d=>d.entries[1].daily[3].excess=0,
    d=>d.entries[0].daily[1].utcDate=first,d=>d.entries[1].daily[3].qa='fixture-valid',
    d=>d.entries[1].validDays++,d=>d.entries[1].cumulativeExcess=0,d=>d.extra='x'.repeat(9000)]){
    const d=windowFor(second);mutate(d);
    await assert.rejects(read(Response.json(d),second));
  }
});
test('both tiers reject missing and anonymous users',async()=>{
  for(const proxy of [true,false])for(const user of [null,{id:'x'},{id:'x',is_anonymous:true}])
    assert.equal((await handler(()=>({user}),proxy)(new Request(url))).status,401);
});
