import test from 'node:test';
import assert from 'node:assert/strict';
import {preview} from './dev.mjs';
import {handler} from '../../../supabase/functions/p20-urban-growth/handler.mjs';

import {comparison,aggregate} from '../../../supabase/functions/p20-urban-growth/growth.mjs';
import {read} from '../../../supabase/functions/p20-urban-growth/contract.mjs';
const server=preview();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
test.after(()=>server.close());
const url='http://127.0.0.1:'+server.address().port+'/api/p20-urban-growth';
test('catalog and strict GET',async()=>{
 const c=await read(await fetch(url),null);
 assert.deepEqual(c.regions,['all','north','south']);
 assert.equal(c.schema,'p20-urban-growth/change-v1');
 assert.deepEqual(c.years,[2018,2024]);
 assert.deepEqual([c.synthetic,c.width,c.height,c.cellMetres],[true,8,6,100]);
 for(const q of ['x=1','region=north&region=south','region=all&x=1','region='+'x'.repeat(80)])
   assert.equal((await fetch(url+'?'+q)).status,400);
 assert.equal((await fetch(url+'?region=unknown')).status,404);
 assert.equal((await fetch(url,{method:'POST'})).status,405);
});
for(const [id,n,gained,persistent,excluded,other,vegetation] of [
 ['all',48,9,10,2,6,3],['north',24,6,5,0,3,3],['south',24,3,5,2,3,0]
])test(id+' HTTP',async()=>{
 const d=await read(await fetch(url+'?region='+id),id);
 assert.equal(new Set(d.cells.map(c=>c.x+':'+c.y)).size,n);
 assert.deepEqual(d.changeHa,{gained,lost:0,net:gained,persistent,comparable:n-excluded,excluded,convertedFrom:{other,vegetation,water:0}});
 if(id==='all'){
   const at=(x,y)=>d.cells[8*y+x];
   assert.equal(at(5,3).transition,'excluded');
   assert.equal(at(3,5).transition,'excluded');
   assert.equal(at(4,1).transition,'persistent-built');
   assert.equal(at(4,1).lightsAfter,null);
   assert.deepEqual([at(2,0).before,at(2,0).after,at(2,0).lightsBefore,at(2,0).lightsAfter],['vegetation','vegetation',20,30]);
 }
});
test('pure loss and negative net, zero vs missing lights',()=>{
 const {cells,changeHa}=comparison('north');
 for(const c of cells){c.lightsBefore=0;c.lightsAfter=null;}
 const d=aggregate('north',cells);
 assert.deepEqual(d.changeHa,changeHa);
 assert.equal(d.cells[0].lightsBefore,0);
 assert.equal(d.cells[0].lightsAfter,null);
 for(const c of cells){c.before='other';c.after='other';}
 cells[0].before='built';
 const loss=aggregate('north',cells);
 assert.equal(loss.cells[0].transition,'built-loss');
 assert.deepEqual([loss.changeHa.gained,loss.changeHa.lost,loss.changeHa.net],[0,1,-1]);
});
test('reject incomplete grid, invalid classes, lights, region and aggregates',async()=>{
 for(const patch of [{x:1},{y:3},{before:'bad'},{after:null},{lightsAfter:Infinity},{lightsBefore:-1},{lightsAfter:101}]){
   const {cells}=comparison('north');Object.assign(cells[0],patch);
   assert.throws(()=>aggregate('north',cells));
 }
 for(const mutate of [d=>d.cells.pop(),d=>d.cells[1]=d.cells[0],d=>d.cells[0].transition='built-loss',
   d=>d.cells[12].lightsAfter=0,d=>d.changeHa.net++,d=>d.region='south',d=>d.extra='x'.repeat(9000)]){
   const d=comparison('north');mutate(d);
   await assert.rejects(read(Response.json(d),'north'));
 }
});
test('both tiers reject missing and anonymous users',async()=>{
  for(const proxy of [true,false])for(const user of [null,{id:'x'},{id:'x',is_anonymous:true}])
    assert.equal((await handler(()=>({user}),proxy)(new Request(url))).status,401);
});
