import test from 'node:test';
import assert from 'node:assert/strict';
import {preview} from './dev.mjs';
import {handler} from '../../../supabase/functions/p19-forest-carbon/handler.mjs';

import {summary,aggregate} from '../../../supabase/functions/p19-forest-carbon/forest.mjs';
import {read} from '../../../supabase/functions/p19-forest-carbon/contract.mjs';
const server=preview();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
test.after(()=>server.close());
const url='http://127.0.0.1:'+server.address().port+'/api/p19-forest-carbon';
test('catalog and strict query',async()=>{
 const c=await read(await fetch(url),null);
 assert.deepEqual(c.strata,['all','west','east']);
 assert.equal(c.schema,'p19-forest-carbon/footprints-v1');
 assert.equal(c.densityUnit,'Mg dry aboveground biomass/ha');
 assert.equal(c.heightUnit,'m');
 assert.equal(c.minFootprints,2);
 for(const q of ['x=1','stratum=west&stratum=east','stratum=all&x=1','stratum='+'x'.repeat(80)])
   assert.equal((await fetch(url+'?'+q)).status,400);
 assert.equal((await fetch(url+'?stratum=unknown')).status,404);
 assert.equal((await fetch(url,{method:'POST'})).status,405);
});
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6);
for(const [id,n,count,area,mean,sigma] of [['all',7,4,.31,122.7741935,10.96432584],
 ['west',4,3,.25,111.44,11.679178],['east',3,1,.06,null,null]])test(id+' HTTP',async()=>{
 const d=await read(await fetch(url+'?stratum='+id),id);
 assert.equal(d.candidateCount,n);
 assert.equal(d.usableBiomassCount,count);
 near(d.sampledBiomassAreaHa,area);
 const valid=d.footprints.filter(t=>t.density!==null);
 assert.equal(valid.length,count);
 if(count>=2){
   near(d.sampledMeanDensity,mean);
   near(d.illustrativeMeanSigma,sigma);
   near(Math.sqrt(valid.reduce((s,p)=>s+(p.areaHa*p.sigma)**2,0))/area,sigma);
 }else assert.deepEqual([d.sampledMeanDensity,d.illustrativeMeanSigma],[null,null]);
 for(const p of d.footprints){
   if(['W3','E3'].includes(p.id))assert.ok(p.heightM>0&&p.density===null&&p.sigma===null);
   if(p.id==='E2')assert.deepEqual([p.heightM,p.density,p.sigma],[null,null,null]);
 }
});
test('zero, gate equality, defensive copies and invalid inputs',()=>{
 const points=summary('east').footprints;
 Object.assign(points[2],{qa:'usable',density:0,sigma:0,heightM:0});
 assert.equal(aggregate('east',points).usableBiomassCount,2);
 near(aggregate('east',points).sampledMeanDensity,63.75);
 assert.equal(summary('east').footprints[2].density,null);
 for(const patch of [{id:'W2'},{x:NaN},{areaHa:0},{areaHa:Infinity},{density:null},
   {density:-1},{heightM:1e9},{sigma:-1},{sigma:null},{qa:'masked'}]){
   const rows=summary('west').footprints;
   Object.assign(rows[0],patch);
   assert.throws(()=>aggregate('west',rows));
 }
});
test('reject altered sites, QA, units, statistics or overflow',async()=>{
 for(const mutate of [d=>d.footprints.pop(),d=>d.footprints[1]=d.footprints[0],
   d=>d.footprints[2].density=0,d=>d.footprints[5].heightM=1,d=>d.synthetic=false,
   d=>d.densityUnit='kg',d=>d.sampledMeanDensity++,d=>d.illustrativeMeanSigma++,
   d=>d.sampledBiomassAreaHa++,d=>d.extra='x'.repeat(9000)]){
   const d=summary('all');mutate(d);
   await assert.rejects(read(Response.json(d),'all'));
 }
});
test('both tiers reject missing and anonymous users',async()=>{
  for(const proxy of [true,false])for(const user of [null,{id:'x'},{id:'x',is_anonymous:true}])
    assert.equal((await handler(()=>({user}),proxy)(new Request(url))).status,401);
});
