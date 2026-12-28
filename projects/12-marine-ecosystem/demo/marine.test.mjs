import test from 'node:test';
import assert from 'node:assert/strict';
import {preview} from './dev.mjs';
import {handler} from '../../../supabase/functions/p12-marine/handler.mjs';
import {selectMonth,catalog,seasonalRatio} from '../../../supabase/functions/p12-marine/marine.mjs';
import {read} from '../../../supabase/functions/p12-marine/contract.mjs';
const server=preview();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
test.after(()=>server.close());
const url='http://127.0.0.1:'+server.address().port+'/api/p12-marine';
test('catalog and strict GET query',async()=>{
  assert.deepEqual((await read(await fetch(url),null)).months,['2025-03','2025-09']);
  for(const q of ['x=1','month=2025-03&month=2025-09','month=2025-03&x=1','month='+'x'.repeat(80)])
    assert.equal((await fetch(url+'?'+q)).status,400);
  assert.equal((await fetch(url+'?month=2025-01')).status,404);
  assert.equal((await fetch(url,{method:'POST'})).status,405);
});
for(const [month,counts,ch,temp] of [['2025-03',[21,22,19,19],.503,23.605263157894736],
  ['2025-09',[20,20,18,16],.982375,26.60625]])test(month+' HTTP',async()=>{
  const d=await read(await fetch(url+'?month='+month),month);
  assert.deepEqual(d.baselineYears,[2022,2023,2024]);
  assert.equal(d.tiles.length,30);
  const water=d.tiles.filter(t=>!t.land);
  assert.equal(water.length,24);
  for(const [id,t] of d.tiles.entries()){
    assert.deepEqual([t.id,t.x,t.y],[id,id%6,Math.floor(id/6)]);
    if(t.land)assert.deepEqual([t.chlorophyll,t.sst,t.ratio,t.baseline],[null,null,null,null]);
    else if([10,17].includes(id))assert.deepEqual([t.baselineCount,t.baseline,t.ratio],[2,null,null]);
    else{
      assert.ok(t.baseline>0);
      assert.equal(t.ratio,t.chlorophyll===null?null:t.chlorophyll/t.baseline);
    }
  }
  const common=water.filter(t=>t.chlorophyll!==null&&t.sst!==null);
  const r=d.summary;
  assert.deepEqual([r.chlorophyllValid,r.sstValid,r.ratioValid,r.pairedPixels],counts);
  assert.deepEqual([...['chlorophyll','sst','ratio'].map(k=>water.filter(t=>t[k]!==null).length),common.length],counts);
  for(const [k,value,mean] of [['chlorophyll',ch,r.pairedMeanChlorophyll],['sst',temp,r.pairedMeanSst]]){
    assert.ok(Math.abs(mean-value)<1e-10);
    assert.ok(Math.abs(mean-common.reduce((a,t)=>a+t[k],0)/common.length)<1e-10);
  }
  if(month==='2025-09'){
    assert.deepEqual([d.tiles[2].chlorophyll,d.tiles[2].sst],[null,26.9]);
    const t=d.tiles[25];
    assert.deepEqual([t.chlorophyll,t.sst],[1.713,26]);
    assert.ok(Math.abs(t.baseline-1.1811)<1e-12);
    console.log('tile 25 ratio',t.ratio);
  }
});
test('zero vs missing, baseline and copies',()=>{
  assert.equal(seasonalRatio(0,1),0);
  assert.equal(seasonalRatio(null,1),null);
  for(const x of [0,-1,NaN,Infinity])assert.throws(()=>seasonalRatio(1,x));
  const c=catalog();c.baselineYears.pop();c.measures.sst.unit='bad';
  assert.deepEqual(catalog().baselineYears,[2022,2023,2024]);
  assert.notEqual(selectMonth('2025-03').measures.sst.unit,'bad');
});
test('reject malformed grid, metadata, ratios and aggregation',async()=>{
  for(const mutate of [d=>d.tiles.pop(),d=>d.tiles[1]=d.tiles[0],d=>d.tiles[2].chlorophyll=0,
    d=>d.tiles[25].ratio=1.45,d=>d.tiles[25].baseline=0,d=>d.tiles[25].sst=1e100,
    d=>d.measures.sst.unit='K',d=>d.baselineYears.reverse(),d=>d.summary.pairedPixels++,
    d=>d.summary.pairedMeanSst=0,d=>d.extra='x'.repeat(9000)]){
    const d=selectMonth('2025-09');mutate(d);
    await assert.rejects(read(Response.json(d),'2025-09'));
  }
});
test('both tiers reject missing and anonymous users',async()=>{
  for(const proxy of [true,false])for(const user of [null,{id:'x'},{id:'x',is_anonymous:true}])
    assert.equal((await handler(()=>({user}),proxy)(new Request(url))).status,401);
});
