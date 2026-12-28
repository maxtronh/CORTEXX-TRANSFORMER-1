import test from 'node:test';
import assert from 'node:assert/strict';
import {server} from './dev.mjs';
import {handler} from '../../../supabase/functions/p07-neo/handler.mjs';
import {read} from '../../../supabase/functions/p07-neo/contract.mjs';
import {describeOrbit,orbitPoint} from '../../../supabase/functions/p07-neo/geometry.mjs';

const a=describeOrbit('tilted');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-12);
test('radii, path closure, node orientation and plane',()=>{
  for(const id of ['tilted','eccentric','coplanar']){
    const o=describeOrbit(id),e=o.elements;
    assert.deepEqual(o.trace[0],o.trace[180]);
    near(Math.hypot(...o.trace[0]),e.aAu*(1-e.e));
    near(Math.hypot(...o.trace[90]),e.aAu*(1+e.e));
    if(!e.iDeg){assert.equal(o.ascendingNode,null);assert.equal(o.descendingNode,null);continue;}
    near(o.ascendingNode[2],0);near(o.descendingNode[2],0);
    assert.ok(orbitPoint(e,361-e.periDeg)[2]>0&&orbitPoint(e,181-e.periDeg)[2]<0);
  }
});
test('elements and anomaly',()=>{
  for(const [key,value] of [['aAu',0],['aAu',Infinity],['e',-1],['e',1],['iDeg',181],['nodeDeg',360],['periDeg',-1]])
    assert.throws(()=>orbitPoint({...a.elements,[key]:value},0));
  for(const angle of [-1,361,NaN,null])assert.throws(()=>orbitPoint(a.elements,angle));
});
test('loopback catalog, all selections, strict query',async t=>{
  const s=server();await new Promise(r=>s.listen(0,'127.0.0.1',r));t.after(()=>s.close());
  const url='http://127.0.0.1:'+s.address().port+'/api/p07-neo';
  const list=await read(await fetch(url),null);
  for(const {id} of list.available){
    const res=await fetch(url+'?mode=sample&orbit='+id);
    assert.match(res.headers.get('cache-control'),/no-store/);
    assert.equal((await read(res,id)).elements.id,id);
  }
  for(const q of ['date=now','mode=live','orbit=x&orbit=y','mode=sample&mode=sample','orbit='+'x'.repeat(81)])
    assert.equal((await fetch(url+'?'+q)).status,400);
  assert.equal((await fetch(url+'?orbit=unknown')).status,404);
  assert.equal((await fetch(url,{method:'POST'})).status,405);
});
test('metadata, order, missing, oversize and wrong ID',async()=>{
  for(const bad of [{},null,{...a,center:'Earth'},{...a,frame:''},{...a,distanceUnit:'km'},
    {...a,trace:a.trace.toReversed()},{...a,extra:true},describeOrbit('eccentric'),'x'.repeat(25000)])
    await assert.rejects(read(Response.json(bad),'tilted'));
});
test('both tiers deny missing and anonymous users, no substitution',async()=>{
  const req=new Request('http://localhost/p07-neo');
  for(const proxy of [true,false])for(const user of [null,{id:'a'},{id:'a',is_anonymous:true}])
    assert.equal((await handler(()=>({user}),proxy)(req)).status,401);
  const user={id:'demo',is_anonymous:false};
  for(const code of [401,503])assert.equal((await handler(()=>({user,invokeRaw:()=>new Response(null,{status:code})}),true)(req)).status,code);
});
