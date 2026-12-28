import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {dates,selectDay} from '../../../supabase/functions/p06-air-quality/model.mjs';
import {inHour,validate,buildDay,limit,readBounded} from '../../../supabase/functions/p06-air-quality/contract.mjs';
import {buildHandler} from '../../../supabase/functions/p06-air-quality/handler.mjs';
import {airRoute} from '../proxy.mjs';
import {preview,mockClient} from '../dev.mjs';

const base='/api/p06-air-quality';
const req=(q='')=>new Request('http://fixture.invalid'+base+q);
const handler=buildHandler(()=>({id:'fixture',is_anonymous:false}));
const date=dates[0];
test('loopback through adapter and handler, all dates and provenance',async t=>{
  const server=preview().listen(0,'127.0.0.1');
  t.after(()=>server.close());await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  assert.equal((await fetch(origin+'/model.mjs')).status,404);
  const catalog=validate(await readBounded(await fetch(origin+base)));
  assert.deepEqual(catalog.dates,dates);
  for(const [i,d] of dates.entries()){
    const r=await fetch(origin+base+'?date='+d);
    assert.match(r.headers.get('cache-control'),/no-store/);
    const data=validate(await readBounded(r),d);
    assert.deepEqual(data,selectDay(d));
    assert.deepEqual(data.summary,{usableCells:[8,8,7][i],totalCells:9,reportingMonitors:[4,3,4][i],
      totalMonitors:4,matched:[2,1,1][i]});
  }
});
test('method, unsupported dates, mode and malformed or duplicate keys',async()=>{
  for(const [q,status] of [['?date=2025-02-29',400],['?date=2025-11-01',404],['?date=',400],
    ['?date='+date+'&date='+date,400],['?mode=observed',404],['?mode=live',400],['?x=5',400],
    ['?mode='+'s'.repeat(101),400]]){
    assert.equal((await handler(req(q))).status,status);
  }
  assert.equal((await handler(new Request(req(),{method:'POST'}))).status,405);
  assert.equal((await handler(new Request('http://fixture.invalid/other'))).status,404);
});
test('strict UTC half-open intervals at both endpoints and across midnight',()=>{
  const a=date+'T06:00:00Z',b=date+'T07:00:00Z';
  assert.equal(inHour(a,a,b),true);
  assert.equal(inHour(b,a,b),false);
  assert.equal(inHour(date+'T06:59:59Z',a,b),true);
  assert.equal(inHour(date+'T23:59:59Z',date+'T23:00:00Z',dates[1]+'T00:00:00Z'),true);
  for(const invalid of [a.slice(0,-1),'2025-02-29T06:00:00Z',date+'T24:00:00Z',null])
    assert.throws(()=>inHour(invalid,a,b));
  assert.throws(()=>inHour(a,a,a));assert.throws(()=>inHour(a,b,a));
  assert.throws(()=>inHour(a,a,date+'T08:00:00Z'));
});
test('screened retrieval, missing monitor, exterior and time mismatch are distinct',()=>{
  const a=selectDay(date),b=selectDay(dates[1]);
  assert.equal(a.matches[2].status,'Retrieval outside monitor averaging interval');
  assert.equal(a.matches[3].status,'Outside fixture grid');
  assert.equal(b.matches[0].status,'Satellite retrieval screened');
  assert.equal(b.matches[2].status,'Missing monitor value');
  assert.equal(b.matches[0].pairedAod,null);
  assert.equal(b.matches[0].pm25,25);
});
test('independent zeros survive without imputation',()=>{
  const d=selectDay(date);
  d.cells[4].aod=0;d.monitors[0].pm25=0;
  const result=buildDay(date,d.cells,d.monitors);
  assert.equal(result.matches[0].pairedAod,0);
  assert.equal(result.matches[0].pm25,0);
  assert.equal(result.summary.reportingMonitors,4);
  assert.equal(result.summary.usableCells,8);
});
test('reject missing metadata, malformed numbers, units, geometry, times and summaries',()=>{
  for(const mutate of [d=>delete d.scene.provenance,d=>d.dataMode='observed',d=>d.date=dates[1],
    d=>d.metrics.aod.unit='ppm',d=>d.metrics.pm25.unit='AQI',d=>d.extra=true,d=>d.cells=[],
    d=>d.cells[0].aod=NaN,d=>d.cells[0].qa='screened',d=>d.cells[2].lon=0,d=>d.cells[1].id='C0',
    d=>d.cells[0].aod=-1,d=>d.cells[0].aod='0',d=>d.cells[0].retrievalUtc=date+'T06:20:00',
    d=>d.monitors[0].pm25=Infinity,d=>d.monitors[0].pm25=-2,d=>d.monitors[0].pm25=false,
    d=>d.monitors[0].endUtc=date+'T09:00:00Z',d=>d.monitors[0].cell='C1',
    d=>d.matches[0].pairedAod=123,d=>d.summary.matched=9]){
    const d=structuredClone(selectDay(date));mutate(d);assert.throws(()=>validate(d,date));
  }
});
test('reject overflow, invalid UTF8 and empty body',async()=>{
  for(const body of ['x'.repeat(limit+1),new Uint8Array([255]),null])
    await assert.rejects(readBounded(new Response(body)));
});
test('nonanonymous checks on both tiers and no service error fallback',async()=>{
  for(const user of [null,{}, {id:'guest',is_anonymous:true},{id:'u'}]){
    assert.equal((await buildHandler(()=>user)(req())).status,401);
    assert.equal((await airRoute(req(),()=>({auth:{getUser:()=>({data:{user}})}}))).status,401);
  }
  assert.equal((await buildHandler(()=>{throw Error();})(req())).status,503);
  for(const [scenario,code] of [['failure',503],['empty',502],['units',502],['denied',401]])
    assert.equal((await airRoute(req('?date='+date),()=>mockClient(scenario))).status,code);
});
