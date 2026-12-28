import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildHandler} from '../../../supabase/functions/p02-agriculture/handler.mjs';
const url='http://test/functions/v1/p02-agriculture/weather?preset=nagpur&start=2024-08-01&end=2024-08-02';
const fixture={header:{time_standard:'UTC',fill_value:-999},parameters:{T2M:{units:'C'},PRECTOTCORR:{units:'mm/day'}},
  properties:{parameter:{T2M:{20240801:26.51,20240802:-999},PRECTOTCORR:{20240801:0}}}};
test('routes the preset and normalizes NASA POWER through UTC without replacing missing values with zero',async()=>{
  const h=buildHandler({authorize:()=>({id:'test',is_anonymous:false}),now:()=>Date.UTC(2025,0,1),fetchPower:async input=>{
    const q=new URL(input).searchParams;
    assert.equal(q.get('time-standard'),'UTC');
    assert.equal(q.get('longitude'),'79.0882');
    return Response.json(fixture);
  }});
  const p=await h(new Request('http://test/p02-agriculture/presets'));
  assert.equal((await p.json()).presets[0].id,'nagpur');
  const out=await h(new Request(url));assert.equal(out.status,200);
  assert.deepEqual((await out.json()).observations,[
    {date:'2024-08-01',temperature_c:26.51,rainfall_mm:0},
    {date:'2024-08-02',temperature_c:null,rainfall_mm:null},
  ]);
});
test('rejects unknown regions, invalid calendar dates and overlong ranges before network activity',async()=>{
  const h=buildHandler({authorize:()=>({id:'test',is_anonymous:false}),now:()=>Date.UTC(2025,0,1),fetchPower:()=>assert.fail('upstream must not be called')});
  for(const [href,status] of [[url.replace('nagpur','other'),404],
    [url.replace('2024-08-02','2024-11-02'),422],[url.replace('2024-08-02','2024-08-32'),422],
    [url.replace('2024-08-02','2025-01-01'),422]]) assert.equal((await h(new Request(href))).status,status);
  assert.equal((await h(new Request(url,{method:'POST'}))).status,405);
});
test('rejects changing upstream units and does not expose upstream failures',async()=>{
  const h=buildHandler({authorize:()=>({id:'test',is_anonymous:false}),fetchPower:()=>Response.json({...fixture,header:{time_standard:'LST'}})});
  const r=await h(new Request(url));assert.equal(r.status,502);
  assert.equal((await r.json()).error,'NASA POWER data unavailable.');
});
