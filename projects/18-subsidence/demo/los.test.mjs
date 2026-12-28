import test from 'node:test';
import assert from 'node:assert/strict';
import {preview} from './dev.mjs';
import {handler} from '../../../supabase/functions/p18-subsidence/handler.mjs';
import {snapshot,relative} from '../../../supabase/functions/p18-subsidence/los.mjs';
import {read} from '../../../supabase/functions/p18-subsidence/contract.mjs';
const server=preview();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
test.after(()=>server.close());
const url='http://127.0.0.1:'+server.address().port+'/api/p18-subsidence';
const dates=['2025-02-01','2025-02-13','2025-02-25','2025-03-09'];
test('catalog and strict GET',async()=>{
 const c=await read(await fetch(url),null);
 assert.deepEqual(c.dates,dates);
 assert.equal(c.schema,'p18-subsidence/los-v1');
 assert.equal(c.synthetic,true);
 assert.equal(c.sign,'Positive toward the sensor');
 assert.equal(c.unit,'mm');
 assert.equal(c.referenceId,'R0');
 for(const q of ['x=1','track=ascending','date='+dates[0],'track=ascending&date='+dates[0]+'&x=1','track=ascending&track=descending&date='+dates[0]])
   assert.equal((await fetch(url+'?'+q)).status,400);
 for(const q of ['track=bad&date='+dates[0],'track=ascending&date=2025-02-16'])
   assert.equal((await fetch(url+'?'+q)).status,404);
 assert.equal((await fetch(url,{method:'POST'})).status,405);
});
for(const [track,expected] of [
 ['ascending',[[0,0,0,0,0],[0,-4,-1,4,0],[0,-8,-1,5,null],[0,-9,0,7,1]]],
 ['descending',[[0,0,0,0,0],[0,-1,2,-2,2],[null,null,null,null,null],[0,-6,0,-8,0]]]
])test(track+' all HTTP snapshots and histories',async()=>{
 for(const [k,date] of dates.entries()){
   const d=await read(await fetch(url+'?track='+track+'&date='+date),[track,date]);
   const points=d.observations;
   assert.deepEqual(points.map(p=>p.id),['R0','P1','P2','P3','P4']);
   assert.deepEqual(points.map(p=>p.relativeMm),expected[k]);
   for(const [i,p] of points.entries()){
     assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));
     assert.deepEqual(p.history.map(h=>h.date),dates);
     for(const [j,h] of p.history.entries()){
       const ref=points[0].history[j];
       assert.ok(Number.isFinite(h.original)&&h.coherence>=0&&h.coherence<=1);
       assert.equal(h.relativeMm,expected[j][i]);
       assert.equal(h.relativeMm,h.reason?null:h.original-ref.original);
     }
   }
   if(k===2&&track==='ascending'){
     assert.equal(points[4].coherence,.59);
     assert.match(points[4].reason,/pixel/);
   }
   if(k===2&&track==='descending'){
     assert.equal(points[0].coherence,.52);
     assert.equal(d.referenceMm,null);
     assert.ok(points.every(p=>p.reason.startsWith('reference')));
   }
 }
});
test('inclusive coherence, zero, signed values and bounds',()=>{
 assert.equal(relative(3,.65,3,.65).relativeMm,0);
 assert.equal(relative(0,.65,3,.65).relativeMm,-3);
 assert.equal(relative(0,.649,0,1).relativeMm,null);
 assert.equal(relative(0,1,0,.649).relativeMm,null);
 for(const v of [null,NaN,Infinity,-.1,1.1])assert.throws(()=>relative(1,v,0,1));
});
test('reject track mixing, malformed points, histories and oversize',async()=>{
 for(const mutate of [d=>d.observations.pop(),d=>d.observations[1]=d.observations[0],
    d=>d.observations[0].x=null,d=>d.observations[1].history.reverse(),
    d=>d.observations[2].history[1].original++,d=>d.observations[3].coherence=2,
    d=>d.observations[4].relativeMm=0,d=>d.referenceMm++,d=>d.track='descending',d=>d.extra='x'.repeat(9000)]){
    const d=snapshot('ascending',dates[2]);mutate(d);
    await assert.rejects(read(Response.json(d),['ascending',dates[2]]));
 }
});
test('both tiers reject missing and anonymous users',async()=>{
  for(const proxy of [true,false])for(const user of [null,{id:'x'},{id:'x',is_anonymous:true}])
    assert.equal((await handler(()=>({user}),proxy)(new Request(url))).status,401);
});
