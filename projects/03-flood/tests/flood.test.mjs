import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {preview} from '../dev.mjs';
import {floodRoute} from '../proxy.mjs';
import {protectedFlood,handleFlood} from '../../../supabase/functions/p03-flood/handler.mjs';
import {catalog,validateExtent,readJson,limits} from '../../../supabase/functions/p03-flood/contract.mjs';

const url='https://fixture.invalid/api/p03-flood/';
const query='extent?event=nagpur-demo&acquisition=demo-01';
const req=(path=query)=>new Request(url+path);
const sample=await handleFlood(req()).json();
const validate=d=>validateExtent(d,'demo-01');

test('real loopback HTTP serves the shell, catalog and three matching acquisitions',async t=>{
  const server=preview().listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  assert.match(await (await fetch(origin)).text(),/data-preview="synthetic"/);
  assert.equal((await fetch(origin+'/demo.mjs')).status,404);
  const base=origin+'/api/p03-flood/';
  const event=catalog(await (await fetch(base+'events')).json());
  for(const a of event.acquisitions){
    const r=await fetch(base+query.replace('demo-01',a.id));
    assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);
    assert.equal(validateExtent(await readJson(r),a.id).metadata.acquiredAt,a.acquiredAt);
  }
  assert.deepEqual(await (await fetch(origin+'/'+query)).json(),sample);
});
test('bounded GET rejects missing, duplicate, extra, oversize, unknown and historical',async()=>{
  for(const [path,status] of [['extent',400],[query+'&event=x',400],[query+'&acquisition=x',400],
    [query+'&x=1',400],['events?x=1',400],['events?mode='+('a'.repeat(201)),400],
    ['events?mode=historical',404],[query+'&mode=historical',404],['events?mode=real',400],
    [query.replace('demo-01','constructor'),404],[query.replace('nagpur','other'),404],['x',404]]){
    const r=handleFlood(req(path));
    assert.equal(r.status,status,path);assert.ok((await r.json()).error);
    assert.match(r.headers.get('cache-control'),/no-store/);
  }
  const r=handleFlood(new Request(url+'events',{method:'POST'}));
  assert.equal(r.status,405);assert.equal(r.headers.get('Allow'),'GET');
});
test('metadata cannot change region, time, mode, source or QA',()=>{
  for(const key of ['bounds','acquisitionId','acquiredAt','eventId','coverage','limits','qa','source','crs','dataMode']){
    const d=structuredClone(sample);delete d.metadata[key];assert.throws(()=>validate(d));
  }
  assert.throws(()=>validateExtent(sample,'demo-02'));
  assert.throws(()=>catalog({events:[]}));
});
test('reject malformed positions, open, crossing, repeated, degenerate and oversized rings',()=>{
  for(const ring of [null,[],[[79,21.1]],[[79,21.1],[79.1,21.2],[79,21.2],[79.1,21.1],[79,21.1]],
    ...[[NaN,21.1],[79,Infinity],[21,79],[79,21.1,4],[78,21.1],[79,22],[79,21.1]].map(p=>
      [[79,21.1],p,[79.1,21.1],[79,21.1]]),
    [[79,21.1],[79.1,21.1],[79.2,21.1],[79,21.1]],
    [[79,21.1],[79.1,21.1],[79.1,21.2],[79,21.2]],Array(129).fill([79,21.1])]){
    const d=structuredClone(sample);d.features[0].geometry.coordinates=[ring];assert.throws(()=>validate(d));
  }
});
test('never truncate holes or MultiPolygon',()=>{
  const d=structuredClone(sample),g=d.features[0].geometry;
  g.coordinates.push(g.coordinates[0]);assert.throws(()=>validate(d));
  g.type='MultiPolygon';g.coordinates=[g.coordinates];assert.throws(()=>validate(d));
});
test('multiple polygons, duplicate identifiers and feature budget',()=>{
  const d=structuredClone(sample);
  const add=id=>d.features.push({...d.features[0],id});
  add('second');assert.equal(validate(d).features.length,2);
  add('second');assert.throws(()=>validate(d));d.features.pop();
  for(let i=2;i<=limits.features;i++)add('shape-'+i);
  assert.throws(()=>validate(d));
});
test('empty and unavailable are explicit, missing features cannot look empty',()=>{
  const d=structuredClone(sample);delete d.features;assert.throws(()=>validate(d));
  d.features=[];assert.throws(()=>validate(d));
  for(const state of ['empty','no-data']){
    d.metadata.availability=state;assert.equal(validate(d).metadata.availability,state);
  }
});
test('reject invalid JSON and oversized byte streams',async()=>{
  for(const body of ['{','a'.repeat(limits.bytes+1),'é'.repeat(33000)])
    await assert.rejects(readJson(new Response(body)));
});
test('edge gate rejects missing and anonymous users, auth outages fail closed',async()=>{
  for(const user of [null,{}, {id:'a',is_anonymous:true}]){
    assert.equal((await protectedFlood(()=>user)(req())).status,401);
  }
  assert.equal((await protectedFlood(()=>{throw Error();})(req())).status,503);
  assert.equal((await protectedFlood(()=>({id:'u',is_anonymous:false}))(req())).status,200);
});
test('proxy forwards only selected synthetic scene, no fallback on auth or historical errors',async()=>{
  let calls=0;
  const client=()=>({auth:{getUser:()=>({data:{user:{id:'u',is_anonymous:false}}})},
    functions:{invoke:(name,opts)=>{calls++;assert.equal(name,'p03-flood/'+query);
      assert.equal(opts.method,'GET');return {data:sample};}}});
  assert.equal((await floodRoute(req(),()=>null)).status,401);
  assert.equal((await floodRoute(req('events?mode=historical'),client)).status,404);
  assert.equal(calls,0);
  assert.deepEqual(await (await floodRoute(req(),client)).json(),sample);
  assert.equal(calls,1);
  const denied=client();denied.functions.invoke=()=>({error:{context:{status:403}}});
  assert.equal((await floodRoute(req(),()=>denied)).status,403);
});

test('total vertex budget rejects five otherwise valid 111-position rings',()=>{
  const d=structuredClone(sample);
  const ring=Array.from({length:110},(_,i)=>[79.1+0.02*Math.cos(i*Math.PI/55),21.1+0.02*Math.sin(i*Math.PI/55)]);
  ring.push(ring[0]);
  const one=d.features[0];
  one.geometry.coordinates=[ring];
  d.features=Array.from({length:4},(_,i)=>({...one,id:'shape-'+i}));
  assert.equal(validate(d).features.length,4);
  d.features.push({...one,id:'last'});
  assert.throws(()=>validate(d));
});
