'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const script = readFileSync(path.join(__dirname, '../src/wildfire_intelligence/static/wildfire-globe.js'), 'utf8');
const layerNames = ['VIIRS_NOAA20_CorrectedReflectance_TrueColor', 'VIIRS_NOAA20_Thermal_Anomalies_375m_All'];
const india = { code: 'IN', name: 'India', scene_name: 'India · Pilot region', bounds: [75, 15, 80, 21], verified_date: '2025-01-10' };
const usa = { code: 'US', name: 'United States', scene_name: 'United States · Southern California', bounds: [-119.5, 33.5, -117, 34.75], verified_date: '2025-01-08' };

function element() {
  return {
    style: {}, dataset: {}, children: [], listeners: {},
    setAttribute() {},
    setCustomValidity(message) { this.validationMessage = message; },
    reportValidity() { this.validityReported = true; },
    addEventListener(name, listener) { this.listeners[name]…2151 tokens truncated…ent layers without claiming no fires', async () => {
  const { ids } = runApp({ noCesium: true, emptyImg: true, emptyHot: true });
  await waitUntil(() => ids['globe-mode'].textContent === '2D fallback');
  assert.equal(ids['imagery-status'].dataset.state, 'empty');
  assert.match(ids['hotspot-status'].textContent, /coverage could not be confirmed/);
  assert.doesNotMatch(ids['hotspot-status'].textContent, /no fires/i);
});

test('offers retry when verified country metadata fails without issuing imagery requests', async () => {
  const { ids, requested } = runApp({ failConfig: true });
  await waitUntil(() => ids['globe-mode'].textContent === 'Country coverage unavailable');
  assert.equal(ids['country-select'].disabled, true);
  assert.equal(requested.length, 0);
  ids['retry-globe'].fire('click');
  await waitUntil(() => ids['globe-mode'].textContent === '3D globe · no elevation');
  assert.equal(ids['country-select'].disabled, false);
  assert.equal(requested.length, 2);
});

test('retries a failed large scene layer once at lower resolution', async () => {
  const { ids, requestedSizes, added } = runApp({ failLargeImg: true });
  await waitUntil(() => ids['globe-mode'].textContent === '3D globe · no elevation');
  assert.deepEqual(requestedSizes.filter((row) => row.layer === layerNames[0]).map((row) => row.longestSide), [1024, 512]);
  assert.equal(ids['imagery-status'].dataset.state, 'available');
  assert.deepEqual(added, ['base', ...layerNames]);
});

test('live markers only use valid points inside the currently loaded preset', async () => {
  const {ids, document, live} = runApp();
  await waitUntil(() => ids['globe-mode'].textContent === '3D globe · no elevation');
  const feature = (x,y) => ({geometry:{type:'Point',coordinates:[x,y]},properties:{}});
  const emit = (countryCode,features) => document.dispatchEvent({type:'wildfire:firms-observations',detail:{countryCode,features}});
  emit('US',[feature(76,16)]);
  assert.equal(live.size,0);
  emit('IN',[feature(76,16),feature(130,22)]);
  assert.equal(live.size,1);
  ids['country-select'].value='US';
  ids['country-select'].fire('change');
  ids['scene-controls'].fire('submit');
  assert.equal(live.size,0);
  await waitUntil(() => ids['globe-mode'].textContent === '3D globe · no elevation');
});
