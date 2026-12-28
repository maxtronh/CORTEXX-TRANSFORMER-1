import test from 'node:test';
import assert from 'node:assert/strict';
import {preview} from './dev.mjs';
import {handler} from '../../../supabase/functions/p17-solar/handler.mjs';
import {topColor} from './display.mjs';
import {summarize,calculate} from '../../../supabase/functions/p17-solar/solar.mjs';
import {read} from '../../../supabase/functions/p17-solar/contract.mjs';
const server=preview();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
test.after(()=>server.close());
const url='http://127.0.0.1:'+server.address().port+'/api/p17-solar';
test('catalog and strict query',async()=>{
 assert.deepEqual((await read(await fetch(url),null)).windows,['dry','cloudy']);
 for(const q of ['x=1','window=dry&window=cloudy','window=dry&x=1','window='+'x'.repeat(80)])
   assert.equal((await fetch(url+'?'+q)).status,400);
 assert.equal((await fetch(url+'?window=unknown')).status,404);
 assert.equal((await fetch(url,{method:'POST'})).status,405);
});
for(const id of ['dry','cloudy'])test(id+' HTTP',async()=>{
 const d=await read(await fetch(url+'?window='+id),id),dry=id==='dry';
 const dates=[2,3,4,5,6].map(day=>'2025-'+(dry?'03':'08')+'-0'+day);
 assert.equal(d.dayStandard,'UTC+05:30');
 assert.equal(d.unit,'kWh/m\xb2/day');
 assert.deepEqual(d.localDates,dates);
 assert.deepEqual(d.commonDates,(dry?[0,1,3,4]:[2,3]).map(i=>dates[i]));
 assert.deepEqual(d.results.map(r=>r.id),['west','north','east','south']);
 assert.deepEqual(d.results.map(r=>r.observedDays),dry?[5,5,4,5]:[4,5,3,4]);
 assert.deepEqual(d.results.map(r=>r.availableDayMean),dry?[5.48,5.42,5.375,4.88]:[3.625,3.32,9.1/3,2.975]);
 assert.deepEqual(d.results.map(r=>r.commonDayMean),dry?[5.4,5.4,5.375,4.85]:Array(4).fill(null));
 for(const r of d.results)r.observations.forEach((o,i)=>{
   assert.equal(o.localDate,dates[i]);
   assert.equal(o.inCommon,d.commonDates.includes(o.localDate));
 });
 if(dry)assert.equal(d.results[2].observations[2].ghi,null);
});
test('three days qualify, two and none withheld, zero stays gold',()=>{
 for(const n of [3,2,0]){
   const d=calculate('dry',Array.from({length:4},()=>Array.from({length:5},(_,i)=>i<n?0:null)));
   assert.equal(d.comparable,n===3);
   assert.equal(d.results[0].availableDayMean,n?0:null);
   assert.equal(d.results[0].commonDayMean,n===3?0:null);
   assert.equal(topColor(d.results[0].commonDayMean),n===3?'#ffd88b':'#a1a5b1');
 }
 for(const bad of [-1,NaN,Infinity,undefined])assert.throws(()=>calculate('dry',Array(4).fill([0,1,2,3,bad])));
});
test('reject altered sites, dates, common flags, summaries and overflow',async()=>{
 for(const mutate of [d=>d.results.pop(),d=>d.results[1]=d.results[0],d=>d.localDates.reverse(),
   d=>d.commonDates.pop(),d=>d.results[0].observations[0].inCommon=false,
   d=>d.results[2].observations[2].ghi=0,d=>d.results[1].observedDays--,
   d=>d.results[1].commonDayMean++,d=>d.extra='x'.repeat(9000)]){
   const d=summarize('dry');mutate(d);
   await assert.rejects(read(Response.json(d),'dry'));
 }
});
test('both tiers reject missing and anonymous users',async()=>{
  for(const proxy of [true,false])for(const user of [null,{id:'x'},{id:'x',is_anonymous:true}])
    assert.equal((await handler(()=>({user}),proxy)(new Request(url))).status,401);
});
