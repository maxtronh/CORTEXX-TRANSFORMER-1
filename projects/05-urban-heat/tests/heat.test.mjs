import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {dates,limit,summarize,validate,readBounded} from '../src/urban_heat_intelligence/static/heat-contract.mjs';
import {buildHandler} from '../../../supabase/functions/p05-urban-heat/handler.mjs';
import {fixtureClient,loadBundle,preview} from '../dev.mjs';
import {heatRoute} from '../proxy.mjs';

const bundle=await loadBundle(process.env.HEAT_BUNDLE??'heat-bundle.json');
const packet=bundle.all;
const member={id:'fixture',is_anonymous:false};
const run=buildHandler(()=>member);
const endpoint='https://fixture.invalid/functions/v1/p05-urban-heat/summarize';
const post=(body,type='application/json')=>new Request(endpoint,{
  method:'POST',headers:{'Content-Type':type},body:typeof body==='string'?body:JSON.stringify(body)
});
const url='/api/p05-urban-heat/map?mode=synthetic&date=';
const req=(date='all')=>new Request('https://fixture.invalid'+url+date);
test('all four exporter packets cross real loopback HTTP, adapter and protected handler',async t=>{
  const server=preview(bundle).listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  for(const [i,date] of dates.entries()){
    const r=await fetch('http://127.0.0.1:'+server.address().port+url+date);
    assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);
    const data=await readBounded(r);
    assert.deepEqual(data.packet,bundle[date]);
    assert.deepEqual(data.summary,summarize(bundle[date],date));
    assert.equal(data.summary.valid_cells,[63,63,62,63][i]);
    assert.equal(data.summary.hotspots,28);
  }
});
test('strict identity, ranges, missing fields, hotspot type, uniqueness and zone',async()=>{
  for(const patch of [{hotspot:1},{hotspot:'false'},{hotspot:undefined},{zone:'water'},
    {lat:0},{lon:80},{mean_lst_c:null},{mean_lst_c:77},{mean_uhi_delta_c:-999},
    {valid_scenes:4},{valid_scenes:0},{valid_scenes:1.5},{id:''},{id:packet.cells[1].id}]){
    const p=structuredClone(packet);Object.assign(p.cells[0],patch);
    assert.throws(()=>validate(p));
    assert.equal((await run(post(p))).status,422);
  }
  for(const patch of [{version:2},{study:'other'},{data_mode:'observed'},{units:{}},
    {date:null},{date:'2024-02-30'},{cells:null},{cells:Array(2501).fill({})}]){
    assert.equal((await run(post({...packet,...patch}))).status,422);
  }
  for(const bad of [NaN,Infinity,-Infinity]){
    const p=structuredClone(packet);p.cells[0].mean_uhi_delta_c=bad;
    assert.throws(()=>validate(p));
  }
  const legacy=structuredClone(packet);delete legacy.date;
  assert.equal(validate(legacy).date,'all');
  legacy.study='Nagpur Pilot Urban Agglomeration';
  assert.equal(validate(legacy).study,packet.study);
  assert.equal((await run(post(legacy))).status,200);
  assert.throws(()=>validate({...legacy,date:'all'}));
  assert.throws(()=>validate(legacy,dates[1]));
});
test('missing cells are excluded, zero retained, unweighted means and empty denominators',()=>{
  const c=packet.cells[0];
  const missing={...c,id:'missing',valid_scenes:0,mean_lst_c:null,mean_uhi_delta_c:null,hotspot:false};
  const zero={...c,id:'zero',valid_scenes:1,mean_lst_c:0,mean_uhi_delta_c:0,hotspot:false};
  const p={...packet,cells:[missing,zero,{...c,valid_scenes:3,mean_lst_c:40,mean_uhi_delta_c:-2}]};
  const s=summarize(p);
  assert.equal(s.valid_cells,2);assert.equal(s.mean_of_cell_means_lst_c,20);
  assert.equal(s.mean_of_cell_means_uhi_delta_c,-1);
  for(const cells of [[],[missing]])assert.equal(summarize({...packet,cells}).mean_of_cell_means_lst_c,null);
});
test('bounded byte streams, invalid UTF8/JSON, methods and media type',async()=>{
  for(const body of ['x'.repeat(limit+1),'é'.repeat(limit/2+1)])assert.equal((await run(post(body))).status,413);
  assert.equal((await run(post('{'))).status,400);
  assert.equal((await run(post(packet,'application/jsonx'))).status,415);
  assert.equal((await run(new Request(endpoint))).status,405);
  await assert.rejects(readBounded(new Response(new Uint8Array([255]))));
});
test('both tiers deny invalid users, adapter rejects extra keys, observed mode, wrong date and summary drift',async()=>{
  for(const user of [null,{}, {id:'guest',is_anonymous:true}])
    assert.equal((await buildHandler(()=>user)(post(packet))).status,401);
  const route=(request,scenario)=>heatRoute(request,()=>fixtureClient(scenario),bundle);
  assert.equal((await route(req(),'denied')).status,401);
  assert.equal((await route(req(),'failure')).status,503);
  assert.equal((await route(req('all&date=all'))).status,400);
  assert.equal((await route(req('all&extra=1'))).status,400);
  assert.equal((await route(new Request(req().url.replace('synthetic','observed')))).status,404);
  assert.equal((await heatRoute(req(),fixtureClient,{all:bundle[dates[1]]})).status,502);
  const bad=fixtureClient();bad.functions.invoke=()=>({data:{...summarize(packet),hotspots:0}});
  assert.equal((await heatRoute(req(),()=>bad,bundle)).status,502);
});
