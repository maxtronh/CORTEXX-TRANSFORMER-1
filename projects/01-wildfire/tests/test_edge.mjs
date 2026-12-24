import {test} from 'node:test';
import assert from 'node:assert/strict';
import regions from '../../../supabase/functions/p01-wildfire/regions.json' with {type:'json'};
import scenes from '../src/wildfire_intelligence/static/map-coverage.json' with {type:'json'};

let handle, identity, csv;
const queries = [];
globalThis.Deno = {
  serve(fn) { handle = fn; },
  env: {get(name) {
    if (name === 'WILDFIRE_ALLOWED_ORIGINS') return 'null,*,https://app.invalid';
    return name === 'SUPABASE_URL' ? 'https://auth.invalid' : 'fixture';
  }}
};
globalThis.fetch = async url => {
  if (url.hostname === 'auth.invalid') return identity === 401
    ? new Response(null,{status:401}) : Response.json(identity);
  queries.push(url.pathname);
  return new Response(csv);
};
await import('../../../supabase/functions/p01-wildfire/index.ts');
const get = (query,origin='https://app.invalid') => handle(new Request('https://edge.invalid/?'+query,
  {headers:{Origin:origin, Authorization:'Bearer fixture'}}));
const header = 'latitude,longitude,acq_date,acq_time,confidence,frp\n';

test('11 scene bounds agree with the edge catalog',()=>{
  assert.equal(scenes.countries.length,11);
  assert.deepEqual(Object.fromEntries(scenes.countries.map(c=>[c.code,c.bounds])),regions);
});
test('reject unknown, duplicate and extended queries and opaque origins',async()=>{
  assert.equal((await get('region=ZZ')).status,404);
  for (const query of ['region=IN&region=AU','region=IN&days=2','region=IN&source=x'])
    assert.equal((await get(query)).status,400);
  assert.equal((await get('region=IN','null')).status,403);
  assert.equal(queries.length,0);
});
test('invalid, expired and anonymous identities cannot query FIRMS',async()=>{
  for (identity of [401,{}, {id:'x'}, {id:'guest',is_anonymous:true}])
    assert.equal((await get('region=IN')).status,401);
  assert.equal(queries.length,0);
});
test('malformed data fails closed while header-only CSV is an empty observation set',async()=>{
  identity={id:'member',is_anonymous:false};
  for(csv of ['', 'html',header+'bad',header+'21,79,2025-02-30,0530,h,6'])
    assert.equal((await get('region=AU')).status,502);
  csv=header;
  const result=await get('region=AU');
  assert.equal(result.status,200);
  assert.deepEqual((await result.json()).features,[]);
});
test('India contract, one day, bounds, confidence and auth before cache',async()=>{
  identity={id:'member',is_anonymous:false};
  csv=header+'21,79,2025-01-01,0530,h,6\n0,0,2025-01-01,0530,l,1';
  const result=await (await get('region=IN')).json();
  assert.ok(queries.at(-1).endsWith('/VIIRS_NOAA20_NRT/68.1,6.7,97.5,37.1/1'));
  assert.equal(result.metadata.region,'IN');
  assert.equal(result.metadata.source,'VIIRS_NOAA20_NRT');
  assert.equal(result.features.length,1);
  assert.deepEqual(result.features[0].geometry.coordinates,[79,21]);
  assert.equal(result.features[0].properties.confidence_level,'high');
  identity=401;
  assert.equal((await get('region=IN')).status,401);
});
