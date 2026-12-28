import test from 'node:test';
import assert from 'node:assert/strict';
import {preview} from './dev.mjs';
import {handler} from '../../../supabase/functions/p16-ocean/handler.mjs';
import {series,weighted} from '../../../supabase/functions/p16-ocean/level.mjs';
import {read} from '../../../supabase/functions/p16-ocean/contract.mjs';
const server=preview();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
test.after(()=>server.close());
const url='http://127.0.0.1:'+server.address().port+'/api/p16-ocean';
const dates=['2025-01-15','2025-02-15','2025-03-15','2025-04-15'];
test('catalog and strict GET',async()=>{
 assert.deepEqual((await read(await fetch(url),null)).dates,dates);
 for(const q of ['x=1','region=all','date='+dates[0],'region=all&date='+dates[0]+'&x=1','region=all&region=north&date='+dates[0]])
   assert.equal((await fetch(url+'?'+q)).status,400);
 for(const q of ['region=bad&date='+dates[0],'region=all&date=2025-02-16'])
   assert.equal((await fetch(url+'?'+q)).status,404);
 assert.equal((await fetch(url,{method:'POST'})).status,405);
});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6);
for(const [region,n,fraction,counts,means] of [
 ['all',24,.6673033,[22,21,20,20],[-1.999038,.000098,1.904452,3.785386]],
 ['north',12,.6643723,[10,10,10,9],[-5.189011,-2.592810,.004711,2.017020]],
 ['south',12,.6704547,[12,11,10,11],[1.399716,2.762709,3.928528,5.669490]]
])test(region+' four HTTP snapshots',async()=>{
 const maps=[];
 for(const date of dates){
   const d=await read(await fetch(url+'?region='+region+'&date='+date),[region,date]);
   assert.equal(d.map.length,n);
   assert.equal(d.commonCells,n*2/3);
   near(d.coverage,fraction);
   assert.deepEqual(d.series.map(t=>t.validCells),counts);
   d.series.forEach((t,i)=>near(t.meanCm,means[i]));
   d.map.forEach((c,k)=>{
     assert.equal(c.id,k+(region==='south'?12:0));
     assert.equal(c.band,c.id<12?'north':'south');
     assert.equal(c.lon,72.5+(c.id%6)*5);
     assert.equal(c.lat,-15-5*Math.floor(c.id/6));
     near(c.area,2*Math.sin(2.5*Math.PI/180)*Math.cos(c.lat*Math.PI/180));
   });
   maps.push(d.map);
 }
 for(const map of maps)map.forEach((c,i)=>assert.equal(c.inCommonSupport,maps.every(m=>m[i].cm!==null)));
 if(region==='all'){
   assert.equal(maps[0][12].cm,0);
   assert.ok(maps.every(m=>m[2].cm===null));
   assert.ok([maps[0],maps[3]].every(m=>m[5].cm!==null&&!m[5].inCommonSupport));
 }
});
test('50 percent inclusive, below and no support',()=>{
 const rows=[[0,null],[1,2],[2,3],[3,4]];
 assert.deepEqual(weighted([1,1],rows).series.map(r=>r.meanCm),[0,1,2,3]);
 assert.ok(weighted([.99,1],rows).series.every(r=>r.meanCm===null));
 rows[1][0]=null;
 assert.ok(weighted([1,1],rows).series.every(r=>r.meanCm===null));
 assert.throws(()=>weighted([1,1],rows.slice(1)));
 assert.throws(()=>weighted([0,1],rows));
 rows[0][1]=Infinity;
 assert.throws(()=>weighted([1,1],rows));
});
test('reject malformed maps, support and aggregates',async()=>{
 for(const mutate of [d=>d.map.pop(),d=>d.map[1]=d.map[0],d=>d.map[0].lat=100,
   d=>d.map[0].area++,d=>d.map[0].band='south',d=>d.map[2].cm=0,d=>d.map[0].cm=1e10,
   d=>d.map[5].inCommonSupport=true,d=>d.series.reverse(),d=>d.coverage++,
   d=>d.series[1].meanCm=0,d=>d.extra='x'.repeat(9000)]){
   const d=series('all',dates[0]);mutate(d);
   await assert.rejects(read(Response.json(d),['all',dates[0]]));
 }
});
test('both tiers reject missing and anonymous users',async()=>{
  for(const proxy of [true,false])for(const user of [null,{id:'x'},{id:'x',is_anonymous:true}])
    assert.equal((await handler(()=>({user}),proxy)(new Request(url))).status,401);
});
