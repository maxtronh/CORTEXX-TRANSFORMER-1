import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildHandler} from '../../../supabase/functions/p02-agriculture/handler.mjs';
import {preview,sample} from '../fixture.mjs';
import {agricultureRoute} from '../proxy.mjs';
const url='https://fixture.invalid/weather?preset=nagpur&start=2024-08-01&end=2024-08-03';
const user={id:'member',is_anonymous:false};
const handler=(value=sample)=>buildHandler({authorize:()=>user,now:()=>Date.UTC(2025,0,1),fetchPower:()=>Response.json(value)});
test('missing and anonymous identities never fetch',async()=>{
  let count=0;
  for(const identity of [null,{}, {id:'guest',is_anonymous:true}]){
    const h=buildHandler({authorize:()=>identity,fetchPower:()=>count++});
    for(const path of [url,'https://fixture.invalid/presets'])assert.equal((await h(new Request(path))).status,401);
  }
  assert.equal(count,0);
});
test('90 inclusive days, leap day, epoch, duplicates and extras',async()=>{
  for(const [a,b,status] of [['2024-01-01','2024-03-30',200],['2024-01-01','2024-03-31',422],
    ['2024-02-29','2024-02-29',200],['2023-02-29','2023-03-01',422],['1980-12-31','1981-01-01',422],
    ['1981-01-01','1981-01-01',200],['2024-08-02','2024-08-01',422]]){
    const r=await handler()(new Request(url.replace('2024-08-01',a).replace('2024-08-03',b)));
    assert.equal(r.status,status);
    if(status===200)assert.equal((await r.json()).observations.length,(Date.parse(b)-Date.parse(a))/86400000+1);
  }
  for(const suffix of ['&preset=nagpur','&lon=0','&end=2024-01-01'])
    assert.equal((await handler()(new Request(url+suffix))).status,400);
});
test('reject malformed dimensions, unit drift and oversize',async()=>{
  for(const value of [{},'x'.repeat(512001),{...sample,parameters:{...sample.parameters,T2M:{units:'F'}}},
    {...sample,properties:{parameter:{T2M:[],PRECTOTCORR:{}}}}])
    assert.equal((await handler(value)(new Request(url))).status,502);
});
test('fill strings, negative rainfall, absent dates and measured zero',async()=>{
  const value=structuredClone(sample);
  value.header.fill_value='-888';
  value.properties.parameter.T2M[20240801]=-888;
  value.properties.parameter.PRECTOTCORR[20240803]=-1;
  const {observations:o}=await (await handler(value)(new Request(url))).json();
  assert.deepEqual(o.map(x=>[x.temperature_c,x.rainfall_mm]),[[null,0],[null,null],[27,null]]);
});
test('preview and protected handler normalize the same input identically',async()=>{
  const a=await (await preview(new Request(url))).json();
  const b=await (await handler()(new Request(url))).json();
  assert.equal(a.synthetic,true);assert.equal(b.synthetic,false);
  assert.deepEqual({...a,synthetic:false},b);
});
test('same-origin adapter routes only authorized per-request SDK calls and never falls back',async()=>{
  const req=new Request(url.replace('/weather','/api/p02-agriculture/weather'));
  const client=(identity,invoke)=>({auth:{getUser:async()=>({data:{user:identity}})},functions:{invoke}});
  assert.equal((await agricultureRoute(req,()=>null)).status,401);
  assert.equal((await agricultureRoute(req,()=>client({...user,is_anonymous:true}))).status,401);
  assert.equal((await agricultureRoute(req,()=>client(user,()=>({error:{context:{status:401}}})))).status,401);
  assert.equal((await agricultureRoute(req,()=>client(user,()=>({data:{synthetic:true}})))).status,502);
  const r=await agricultureRoute(req,()=>client(user,async(name,opts)=>{
    assert.equal(opts.method,'GET');assert.equal(name,'p02-agriculture/weather'+new URL(url).search);
    return {data:await (await handler()(new Request(url))).json()};
  }));
  assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);
});
