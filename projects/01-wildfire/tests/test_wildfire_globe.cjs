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
    addEventListener(name, listener) { this.listeners[name] = listener; },
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    toDataURL() { return 'data:image/png;base64,test'; },
    fire(name) { this.listeners[name]?.({ preventDefault() {} }); },
  };
}

function waitUntil(check) {
  return new Promise((resolve, reject) => {
    let turns = 0;
    function tick() {
      if (check()) resolve();
      else if (++turns === 100) reject(new Error('Expected browser state was not reached'));
      else setImmediate(tick);
    }
    tick();
  });
}

function runApp({ noWebGL = false, noCesium = false, emptyImg = false, emptyHot = false, failImg = false, failLargeImg = false, failConfig = false } = {}) {
  const ids = Object.fromEntries(['globe', 'retry-globe', 'reset-globe', 'globe-mode', 'imagery-status', 'hotspot-status',
    'country-select', 'scene-date', 'scene-controls', 'scene-title', 'scene-day', 'worldview-link', 'apply-scene', 'sample-date',
    'scene-controls-status'].map((id) => [id, element()]));
  const window = element();
  const requested = [];
  const requestedSizes = [];
  const resources = new Map();
  const added = [];
  const live = new Set();
  const handlers = new Map();
  const cameraDestinations = [];
  let destroyed = 0;
  let flow = 0;
  let sdk = {
    Cartesian3: { fromDegrees: (...coords) => coords },
    Rectangle: { fromDegrees: (...coords) => coords },
    ImageryLayer: class {},
    EllipsoidTerrainProvider: class {},
    Credit: class {},
    Color: { fromCssColorString: (color) => color },
    SingleTileImageryProvider: { async fromUrl(url, options) {
      if (url.startsWith('data:')) return { id: 'base' };
      assert.equal(options.rectangle.length, 4);
      return { id: resources.get(url).layer };
    } },
    Viewer: class {
      constructor(_, options) {
        if (noWebGL) throw Error('WebGL offline');
        assert.equal(options.geocoder, false);
        this.camera = { setView: ({ destination }) => { cameraDestinations.push(destination); } };
        this.canvas = element();
        this.entities = { add(obj) { live.add(obj); return obj; }, remove(obj) { live.delete(obj); } };
        this.destroyed = false;
        this.scene = { globe: {}, requestRender() {}, renderError: { addEventListener() {} } };
        added.push('base');
        this.imageryLayers = {
          get length() { return added.length; },
          get(index) { return added[index]; },
          remove(layer) { added.splice(added.indexOf(layer), 1); },
          addImageryProvider(provider) { added.push(provider.id); },
        };
      }
      isDestroyed() { return this.destroyed; }
      destroy() { this.destroyed = true; destroyed++; }
    },
  };
  const document = {
    addEventListener(type, handler) { handlers.set(type, handler); },
    dispatchEvent(event) { handlers.get(event.type)?.(event); },
    getElementById(id) { return ids[id]; },
    head: { append(node) { queueMicrotask(() => { if (noCesium) node.onerror(); else { window.Cesium = sdk; node.onload(); } }); } },
    createElement(tag) {
      const node = element();
      if (tag === 'script') node.remove = () => {};
      if (tag === 'img') {
        node.naturalWidth = node.naturalHeight = 1;
        node.decode = async () => { assert(resources.has(node.src)); };
      }
      if (tag === 'canvas') {
        node.getContext = () => {
          let image;
          return {
            drawImage(img) { image = img; },
            getImageData() { return { data: [5, 10, 25, resources.get(image.src).empty ? 0 : 255] }; },
          };
        };
      }
      return node;
    },
  };
  async function fetch(address) {
    if (address === '/api/v1/map-coverage') {
      flow++;
      if (failConfig && flow === 1) throw new Error('offline');
      return { ok: true, json: async () => ({ countries: [usa, india], imagery_layer: layerNames[0], hotspot_layer: layerNames[1] }) };
    }
    const url = new URL(address);
    const q = url.searchParams;
    const layer = q.get('LAYERS');
    const longestSide = Math.max(Number(q.get('WIDTH')), Number(q.get('HEIGHT')));
    requestedSizes.push({layer, longestSide});
    requested.push({ day: q.get('TIME'), bbox: q.get('BBOX'), layer, version: q.get('VERSION'), srs: q.get('SRS') });
    return {
      ok: layer !== layerNames[0] || (!failImg && !(failLargeImg && longestSide > 512)),
      headers: { get: () => 'image/png' },
      blob: async () => ({ layer, empty: layer === layerNames[0] ? emptyImg : emptyHot }),
    };
  }
  class BrowserURL extends URL {
    static createObjectURL(data) {
      const url = 'blob:' + resources.size + ':' + data.layer;
      resources.set(url, data);
      return url;
    }
    static revokeObjectURL(url) { resources.delete(url); }
  }
  vm.runInNewContext(script, { document, window, setTimeout, clearTimeout, URLSearchParams, URL: BrowserURL, AbortController, queueMicrotask, fetch, CustomEvent: class { constructor(type, init) { this.type=type; this.detail=init.detail; } } });
  return { ids, window, document, live, resources, requested, requestedSizes, added, cameraDestinations, destroyed: () => destroyed };
}

test('loads the verified India preset, labels provenance and switches country/date on Apply', async () => {
  const { ids, requested, added, cameraDestinations, window, resources, destroyed } = runApp();
  await waitUntil(() => ids['globe-mode'].textContent === '3D globe · no elevation');
  assert.equal(ids['country-select'].value, 'IN');
  assert.equal(ids['scene-date'].value, '2025-01-10');
  assert.equal(ids['scene-date'].max, new Date().toISOString().slice(0, 10));
  assert.equal(ids['scene-title'].textContent, india.scene_name);
  assert.equal(ids['scene-day'].dateTime, '2025-01-10');
  assert.deepEqual(requested, layerNames.map((layer) => ({ day: '2025-01-10', bbox: '75,15,80,21', layer, version: '1.1.1', srs: 'EPSG:4326' })));
  assert.deepEqual(added, ['base', ...layerNames]);
  assert.deepEqual(cameraDestinations.at(-1), india.bounds);

  ids['country-select'].value = 'US';
  ids['country-select'].fire('change');
  assert.equal(ids['scene-date'].value, '2025-01-08');
  assert.equal(requested.length, 2);
  ids['scene-date'].value = '2025-01-09';
  ids['scene-controls'].fire('submit');
  await waitUntil(() => requested.length === 4 && ids['globe-mode'].textContent === '3D globe · no elevation');
  assert.equal(ids['scene-title'].textContent, usa.scene_name);
  assert.equal(ids['scene-day'].dateTime, '2025-01-09');
  assert.equal(requested.at(-1).day, '2025-01-09');
  assert.equal(requested.at(-1).bbox, '-119.5,33.5,-117,34.75');
  assert.equal(new URL(ids['worldview-link'].href).searchParams.get('t'), '2025-01-09T12:00:00Z');

  ids['scene-date'].value = '2999-01-01';
  ids['scene-controls'].fire('submit');
  assert.match(ids['scene-date'].validationMessage, /on or before today/);
  assert.equal(requested.length, 4);
  ids['sample-date'].fire('click');
  await waitUntil(() => requested.length === 6 && ids['globe-mode'].textContent === '3D globe · no elevation');
  assert.equal(requested.at(-1).day, '2025-01-08');
  assert.equal(ids['scene-date'].validationMessage, '');
  window.fire('pagehide');
  assert.equal(resources.size, 0);
  assert.equal(destroyed(), 1, 'reuses one WebGL context across country and date switches');
});

test('distinguishes a transparent hotspot overlay from failed coverage in 3D', async () => {
  const { ids, added } = runApp({ emptyHot: true });
  await waitUntil(() => ids['globe-mode'].textContent === '3D globe · no elevation');
  assert.equal(ids['imagery-status'].dataset.state, 'available');
  assert.equal(ids['hotspot-status'].dataset.state, 'empty');
  assert.match(ids['hotspot-status'].textContent, /does not mean there were no fires/);
  assert.deepEqual(added, ['base', layerNames[0]]);
});

test('uses decoded NASA imagery if WebGL is unavailable', async () => {
  const { ids } = runApp({ noWebGL: true, failImg: true });
  await waitUntil(() => ids['globe-mode'].textContent === '2D fallback');
  assert.equal(ids['imagery-status'].dataset.state, 'unavailable');
  assert.equal(ids['hotspot-status'].dataset.state, 'available');
  assert.match(ids.globe.children[0].children[0].textContent, /Showing available NASA layers in 2D/);
  assert.equal(ids['retry-globe'].disabled, false);
});

test('shows no-coverage fallback with both transparent layers without claiming no fires', async () => {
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
