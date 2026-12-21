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
  const scene=countryCode=>doc.dispatchEvent(new DetailEvent('wildfire:scene',{detail:{countryCode,date:'2025-01-01'}}));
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
