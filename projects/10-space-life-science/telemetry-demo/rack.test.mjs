import test from 'node:test';
import assert from 'node:assert/strict';
import {preview} from './dev.mjs';
import {handler} from '../../../supabase/functions/p10-space-telemetry/handler.mjs';
import {compare,reading} from '../../../supabase/functions/p10-space-telemetry/telemetry.mjs';
import {read} from '../../../supabase/functions/p10-space-telemetry/contract.mjs';
const server=preview();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
test.after(()=>server.close());
const url='http://127.0.0.1:'+server.address().port+'/api/p10-space-telemetry';
test('catalog and query',async()=>{
  const d=await read(await fetch(url),null);
  assert.deepEqual(d.runs.map(r=>r.run),['A','B','C']);
  assert.equal(d.windowMinutes,15);
  for(const q of ['x=1','first=A','second=B','first=&second=B','first=A&second=A','first=A&first=B&second=C','first=A&second=B&x=1'])
    assert.equal((await fetch(url+'?'+q)).status,400);
  assert.equal((await fetch(url+'?first=A&second=D')).status,404);
  assert.equal((await fetch(url,{method:'POST'})).status,405);
});
for(const [x,y,mean,deltas] of [['A','B',.05,[.5,-.7,.6,null,null,-.2]],
  ['B','A',-.05,[-.5,.7,-.6,null,null,.2]],['A','C',-.3,[-1.4,-1.6,.8,.6,.1,-.3]]]){
  test(x+' to '+y+' HTTP',async()=>{
    const d=await read(await fetch(url+'?first='+x+'&second='+y),[x,y]);
    assert.equal(d.pairedMeanDeltaC,mean);
    assert.equal(d.pairCount,y==='C'?6:4);
    assert.deepEqual(d.channels.map(c=>c.deltaC),deltas);
    assert.equal(new Set(d.channels.map(c=>[c.x,c.y,c.z].join())).size,6);
    if(y==='B'){
      assert.equal(d.channels[3].right.status,'missing');
      assert.deepEqual(d.channels[4].right,{raw:294.65,unit:'K',calibration:'unverified',status:'calibration-unverified',c:null});
    }
  });
}
test('zero, missing and finite values',()=>{
  const r={values:[0,null,Infinity,-0],checks:Array(4).fill('pass'),unit:'C'};
  assert.equal(reading(r,0).c,0);
  assert.equal(reading(r,1).c,null);
  assert.throws(()=>reading(r,2));
  assert.equal(reading(r,3).c,0);
});
test('reject malformed and oversized data',async()=>{
  for(const mutate of [x=>x.channels.pop(),x=>x.channels[0].id='R2',x=>x.channels[0].x=1,
    x=>x.channels[0].left.unit='F',x=>x.channels[4].right.status='comparable',
    x=>x.firstStartUtc='yesterday',x=>x.windowMinutes=1,x=>x.channels[1].deltaC=1,
    x=>x.pairedMeanDeltaC=null,x=>x.extra='x'.repeat(9000)]){
    const x=compare('A','B');mutate(x);
    await assert.rejects(read(Response.json(x),['A','B']));
  }
});
test('both tiers reject missing and anonymous users',async()=>{
  for(const proxy of [true,false])for(const user of [null,{id:'x'},{id:'x',is_anonymous:true}])
    assert.equal((await handler(()=>({user}),proxy)(new Request(url))).status,401);
});
