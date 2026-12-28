import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {preview} from '../dev.mjs';
import {coastalRoute} from '../proxy.mjs';
import {compare,scenes} from '../../../supabase/functions/p04-coastal/coast.mjs';
import {validate,validLine,readBody,maxBytes} from '../../../supabase/functions/p04-coastal/contract.mjs';
import {handleCoastal,authenticated} from '../../../supabase/functions/p04-coastal/handler.mjs';

const [a,b,c]=scenes;
const query='comparison?from=demo-a&to=demo-b';
const req=(path=query)=>new Request('https://fixture.invalid/api/p04-coastal/'+path);
const pair=await handleCoastal(req()).json();
const shifts=result=>result.rows.map(r=>r.deltaM);
test('loopback GET serves catalog, original and prefixed comparison paths, no client fixture',async t=>{
  const server=preview().listen(0,'127.0.0.1');
  t.after(()=>server.close());
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port+'/';
  assert.equal((await fetch(origin+'coast.mjs')).status,404);
  for(const prefix of ['','api/p04-coastal/']){
    const catalog=await fetch(origin+prefix+'scenes');
    assert.deepEqual(validate(await readBody(catalog)).scenes,scenes);
    const response=await fetch(origin+prefix+query);
    assert.match(response.headers.get('cache-control'),/no-store/);
    assert.deepEqual(validate(await readBody(response),a.id,b.id),pair);
  }
});
test('signed crossings and independent fixture uncertainty reverse correctly',()=>{
  assert.deepEqual(shifts(compare(a,b)),[4,-3,2]);
  assert.deepEqual(shifts(compare(b,a)),[-4,3,-2]);
  for(const p of [compare(a,b),compare(b,a)]){
    assert.deepEqual(p.rows.map(r=>r.combinedSigmaM),[5,5,5]);
    assert.equal(p.tideDifferenceM,0.02);
  }
});
test('A to C tide gate withholds all shifts and sigmas',()=>{
  const r=compare(a,c);
  assert.equal(r.tideDifferenceM,0.48);assert.equal(r.tideLimitM,0.15);
  assert.equal(r.comparable,false);
  assert.ok(r.rows.every(x=>x.deltaM===null&&x.combinedSigmaM===null&&x.reason.includes('cutoff')));
});
test('inclusive threshold uses raw difference before rounding',()=>{
  assert.equal(compare(a,{...b,tideM:0.45}).comparable,true);
  assert.equal(compare(a,{...b,tideM:0.4501}).comparable,false);
});
test('datum, tide and positional uncertainty fail closed',()=>{
  for(const patch of [{datum:'other'},{datum:null},{tideM:null},{tideM:undefined},{tideM:'0.3'},
      {tideM:NaN},{tideM:Infinity},{tideM:-999},{sigmaM:-1},{sigmaM:null}]){
    const r=compare(a,{...b,...patch});
    assert.ok(r.rows.every(x=>x.reason&&x.deltaM===null&&x.combinedSigmaM===null));
  }
  assert.equal(compare({...a,datum:null},{...b,datum:null}).comparable,false);
});
test('missing, invalid, nonmonotone and oversized lines never produce shifts',()=>{
  for(const line of [undefined,null,[],[[0,0]],[[0,1],[0,2]],[[1,2],[0,2]],[[0,0],[501,0]],
    [[0,0],[1,91]],[[0,0],[1,NaN]],[[0,0],[1,1,1]],Array.from({length:129},(_,i)=>[i,0])]){
    assert.equal(validLine(line),false);
    assert.ok(compare(a,{...b,line}).rows.every(r=>r.reason&&r.deltaM===null));
  }
});
test('interpolation never extrapolates beyond coverage',()=>{
  const r=compare(a,{...b,line:[[200,30],[300,50]]});
  assert.deepEqual(r.rows.map(x=>x.selected),[null,40,null]);
  assert.deepEqual(shifts(r),[null,-4,null]);
  assert.match(r.rows[0].reason,/No comparison crossing/);
});
test('query keys, modes, scene identity, method and length',async()=>{
  for(const [path,status] of [['comparison',400],[query+'&from=x',400],[query+'&to=x',400],
    [query+'&other=x',400],['scenes?to=x',400],['scenes?mode=synthetic&mode=synthetic',400],
    ['scenes?mode=historical',404],[query+'&mode=historical',404],['scenes?mode=foo',400],
    ['scenes?mode='+'s'.repeat(101),400],['other',404],[query.replace('demo-b','constructor'),404],
    [query.replace('demo-b','demo-a'),422]]){
    const r=handleCoastal(req(path));
    assert.equal(r.status,status,path);assert.match(r.headers.get('cache-control'),/no-store/);
    assert.ok((await r.json()).error);
  }
  const r=handleCoastal(new Request(req(),{method:'POST'}));
  assert.equal(r.status,405);assert.equal(r.headers.get('Allow'),'GET');
});
test('strict envelope rejects tampered dates, sources, geometry, transects, ordering and results',()=>{
  for(const change of [x=>x.version='v0',x=>x.dataMode='historical',x=>x.scenes.reverse(),
    x=>x.scenes[0].date=c.date,x=>x.scenes[0].source='provider',x=>x.scenes[0].line.reverse(),
    x=>x.result.rows[0].along=200,x=>x.result.rows.pop(),x=>x.result.rows[0].deltaM=9,
    x=>x.result.rows[1].combinedSigmaM=0,x=>x.result.first=c.id]){
    const d=structuredClone(pair);change(d);assert.throws(()=>validate(d,a.id,b.id));
  }
});
test('reject oversized and invalid UTF-8 responses',async()=>{
  await assert.rejects(readBody(new Response('x'.repeat(maxBytes+1))));
  await assert.rejects(readBody(new Response(new Uint8Array([255]))));
});
test('edge and host require non-anonymous app user',async()=>{
  for(const user of [null,{}, {id:'guest',is_anonymous:true}]){
    assert.equal((await authenticated(()=>user)(req())).status,401);
    assert.equal((await coastalRoute(req(),()=>({auth:{getUser:()=>({data:{user}})}}))).status,401);
  }
  assert.equal((await authenticated(()=>{throw Error();})(req())).status,503);
  assert.equal((await authenticated(()=>({id:'user',is_anonymous:false}))(req())).status,200);
});
test('proxy preserves pair and rejects historical and upstream failures without fallback',async()=>{
  let calls=0;
  const client={auth:{getUser:()=>({data:{user:{id:'user',is_anonymous:false}}})},
    functions:{invoke:(path,opts)=>{
      calls++;assert.equal(path,'p04-coastal/'+query);assert.equal(opts.method,'GET');return {data:pair};
    }}};
  assert.equal((await coastalRoute(req('scenes?mode=historical'),()=>client)).status,404);
  assert.equal(calls,0);
  assert.deepEqual(await (await coastalRoute(req(),()=>client)).json(),pair);
  client.functions.invoke=()=>({error:{context:{status:403}}});
  assert.equal((await coastalRoute(req(),()=>client)).status,403);
});
