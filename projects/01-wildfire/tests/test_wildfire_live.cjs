'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const {runInNewContext} = require('node:vm');
test('FIRMS avoids stale responses, filters confidence, and explains missing server credentials', async () => {
  class DetailEvent extends Event {
    constructor(type,{detail}) { super(type); this.detail=detail; }
  }
  class Element extends EventTarget {
    constructor() { super(); this.children=[]; this.value='all'; }
    append(...items) { this.children.push(...items); }
    replaceChildren(...items) { this.children=items; }
  }
  const doc=new EventTarget();
  const ui=Object.fromEntries(['load','auto','status','table','caption','rows','filter','question-form','question','answer'].map(n=>['firms-'+n,new Element()]));
  doc.getElementById=id=>ui[id];
  doc.createElement=()=>new Element();
  const calls=[], published=[];
  doc.addEventListener('wildfire:firms-observations',e=>published.push(e.detail));
  const regions=require('../../../supabase/functions/p01-wildfire/regions.json');
  const scene=countryCode=>doc.dispatchEvent(new DetailEvent('wildfire:scene',{detail:{countryCode,bounds:regions[countryCode],date:'2025-01-01'}}));
  const click=()=>ui['firms-load'].dispatchEvent(new Event('click'));
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  runInNewContext(readFileSync(join(__dirname,'../src/wildfire_intelligence/static/wildfire-live.js'),'utf8'),{
    document:doc,window:new EventTarget(),CustomEvent:DetailEvent,AbortController,setTimeout,clearTimeout,
    fetch:(url,options)=>new Promise(resolve=>calls.push({url,options,resolve})),
  });
  const make=confidence_level=>({geometry:{type:'Point',coordinates:[78,21]},properties:{confidence_level, acquired_at_utc:'2025-01-01T10:00:00Z'}});
  const payload={ok:true,json:async()=>({type:'FeatureCollection',features:[make('high'),make('low')],metadata:{retrieved_at_utc:'2025-01-01T12:00:00Z'}})};
  scene('US');assert.equal(calls.length,0);click();
  scene('IN');assert.equal(calls[0].options.signal.aborted,true);
  calls[0].resolve(payload);await flush();assert.equal(ui['firms-rows'].children.length,0);
  click();assert.equal(calls[1].url,'/api/v1/fires/live/IN');
  calls[1].resolve(payload);await flush();assert.equal(ui['firms-rows'].children.length,2);
  ui['firms-filter'].value='high';ui['firms-filter'].dispatchEvent(new Event('change'));
  assert.equal(ui['firms-rows'].children.length,1);
  assert.equal(published.at(-1).features.length,1);
  const ask = text => {
    ui['firms-question'].value = text;
    ui['firms-question-form'].dispatchEvent(new Event('submit', {cancelable:true}));
    return ui['firms-answer'].textContent;
  };
  assert.match(ask('how many detections?'),/Detections: 2/);
  assert.match(ask('high confidence'),/detections: 1/);
  assert.match(ask('latest detection'),/10:00:00/);
  assert.match(ask('strongest frp'),/No FRP/);
  assert.match(ask('what caused the fire'),/Unsupported/);
  click();calls[2].resolve({ok:false,status:503});await flush();
  assert.match(ui['firms-status'].textContent,/key on the server/i);
  assert.equal(ui['firms-table'].hidden,true);
  assert.match(ask('count'), /Load recent observations first/);
});

test('Supabase transport requests the selected region and publishes the same events as the local route', async t => {
  t.mock.timers.enable({apis:['setTimeout','Date'],now:Date.UTC(2025,0,1)});
  class DetailEvent extends Event {
    constructor(type,{detail}) { super(type); this.detail=detail; }
  }
  class Element extends EventTarget {
    constructor() { super(); this.children=[]; this.value='all'; }
    append(...items) { this.children.push(...items); }
    replaceChildren(...items) { this.children=items; }
  }
  const doc=new EventTarget(), win=new EventTarget();
  const ui=Object.fromEntries(['load','auto','status','table','caption','rows','filter'].map(n=>['firms-'+n,new Element()]));
  doc.getElementById=id=>ui[id];
  doc.createElement=()=>new Element();
  const calls=[], published=[];
  let authEvent;
  doc.addEventListener('wildfire:firms-observations',e=>published.push(e.detail));
  const regions=require('../../../supabase/functions/p01-wildfire/regions.json');
  const scene=countryCode=>doc.dispatchEvent(new DetailEvent('wildfire:scene',{detail:{countryCode,bounds:regions[countryCode],date:'2025-01-01'}}));
  const click=()=>ui['firms-load'].dispatchEvent(new Event('click'));
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  runInNewContext(readFileSync(join(__dirname,'../src/wildfire_intelligence/static/wildfire-live.js'),'utf8'),{
    document:doc,window:win,Date,CustomEvent:DetailEvent,AbortController,setTimeout,clearTimeout,
    fetch:()=>{throw Error('Hosted route must not fall back to legacy transport');},
  });
  win.CortexWildfire.useSupabase({
    functions:{invoke:(name,options)=>new Promise(resolve=>calls.push({name,options,resolve}))},
    auth:{onAuthStateChange:callback=>{
      authEvent=callback;
      callback('INITIAL_SESSION',{user:{id:'fixture',is_anonymous:false},expires_at:Date.now()/1000+60});
      return {data:{subscription:{unsubscribe(){}}}};
    }},
  });
  const fixture=(region)=>({type:'FeatureCollection',features:[{
    geometry:{type:'Point',coordinates:region==='AU'?[142.5,-37.2]:[79,21]},properties:{confidence_level:'high'},
  }],metadata:{region,source:'VIIRS_NOAA20_NRT',retrieved_at_utc:'2025-01-01T12:00:00Z'}});
  scene('IN');assert.equal(calls.length,0);click();
  assert.equal(calls[0].name,'p01-wildfire?region=IN');
  assert.equal(calls[0].options.method,'GET');
  assert.deepEqual(Object.keys(calls[0].options).sort(),['method','signal']);
  scene('AU');assert.equal(calls[0].options.signal.aborted,true);
  calls[0].resolve({data:fixture('IN')});await flush();
  assert.equal(ui['firms-rows'].children.length,0);
  click();calls[1].resolve({data:fixture('IN')});await flush();
  assert.match(ui['firms-status'].textContent,/Unexpected hosted FIRMS region/);
  click();calls[2].resolve({data:fixture('AU')});await flush();
  assert.equal(published.at(-1).countryCode,'AU');
  assert.equal(published.at(-1).features.length,1);
  click();authEvent('SIGNED_OUT');
  assert.equal(calls[3].options.signal.aborted,true);
  assert.equal(published.at(-1).features.length,0);
  calls[3].resolve({data:fixture('AU')});await flush();
  assert.equal(published.at(-1).features.length,0);
  const session={user:{id:'fixture',is_anonymous:false},expires_at:Date.now()/1000+60};
  for(const invalid of [null,{...session,expires_at:1},{...session,user:{id:'guest',is_anonymous:true}}]){
    authEvent('INITIAL_SESSION',invalid);click();await flush();
    assert.equal(calls.length,4);
    assert.match(ui['firms-status'].textContent,/Sign in/);
  }
  authEvent('SIGNED_IN',session);
  click();ui['firms-auto'].checked=true;
  calls[4].resolve({error:{context:new Response('{}',{status:401})}});await flush();
  assert.match(ui['firms-status'].textContent,/Sign in to CORTEX/);
  assert.equal(ui['firms-auto'].checked,false);
  click();await flush();assert.equal(calls.length,5);
  authEvent('SIGNED_IN',session);
  scene('IN');click();calls[5].resolve({data:fixture('IN')});await flush();
  assert.equal(ui['firms-rows'].children.length,1);
  assert.equal(published.at(-1).features.length,1);
  click();authEvent('SIGNED_IN',{...session,user:{id:'other',is_anonymous:false}});
  assert.equal(calls[6].options.signal.aborted,true);
  assert.equal(published.at(-1).features.length,0);
  click();calls[7].resolve({data:{...fixture('IN'),features:[]}});await flush();
  assert.match(ui['firms-status'].textContent,/zero result/);
  click();calls[8].resolve({data:{...fixture('IN'),features:[null]}});await flush();
  assert.match(ui['firms-status'].textContent,/Invalid observation/);
  scene('AU');click();
  const wrong=fixture('AU');wrong.metadata.source='unexpected';
  calls[9].resolve({data:wrong});await flush();
  assert.match(ui['firms-status'].textContent,/region or source/);
  doc.dispatchEvent(new DetailEvent('wildfire:scene',{detail:{countryCode:'IN',bounds:[68,6,98,38]}}));
  click();const outside=fixture('IN');outside.features[0].geometry.coordinates=[0,0];
  calls[10].resolve({data:outside});await flush();
  assert.match(ui['firms-status'].textContent,/Invalid observation/);
  click();win.dispatchEvent(new Event('pagehide'));
  assert.equal(calls[11].options.signal.aborted,true);
  calls[11].resolve({data:fixture('IN')});await flush();
  assert.equal(published.at(-1).features.length,0);
  scene('AU');click();
  const misplaced=fixture('AU');misplaced.features[0].geometry.coordinates=[79,21];
  calls[12].resolve({data:misplaced});await flush();
  assert.match(ui['firms-status'].textContent,/Invalid observation/);
  assert.equal(ui['firms-rows'].children.length,0);
  assert.equal(published.at(-1).features.length,0);
  click();t.mock.timers.tick(44999);
  assert.equal(calls[13].options.signal.aborted,false);
  t.mock.timers.tick(1);
  assert.equal(calls[13].options.signal.aborted,true);
  assert.match(ui['firms-status'].textContent,/timed out/);
  calls[13].resolve({data:fixture('AU')});await flush();
  assert.equal(ui['firms-rows'].children.length,0);
  click();calls[14].resolve({data:fixture('AU')});await flush();
  assert.equal(ui['firms-rows'].children.length,1);
  click();t.mock.timers.tick(14999);
  assert.equal(calls[15].options.signal.aborted,false);
  t.mock.timers.tick(1);
  assert.equal(calls[15].options.signal.aborted,true);
  calls[15].resolve({data:fixture('AU')});await flush();
  assert.equal(ui['firms-rows'].children.length,0);
  assert.equal(published.at(-1).features.length,0);
  assert.match(ui['firms-status'].textContent,/Sign in/);
  authEvent('SIGNED_OUT');
});
