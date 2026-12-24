/* NASA GIBS dated raster layers. No credentials, terrain, or live-data claims. */
(() => {
  'use strict';

  const byId = (id) => document.getElementById(id);
  const container = byId('globe');
  const retry = byId('retry-globe');
  const reset = byId('reset-globe');
  const mode = byId('globe-mode');
  const countrySelect = byId('country-select');
  const sceneDate = byId('scene-date');
  const controls = byId('scene-controls');
  const apply = byId('apply-scene');
  const sample = byId('sample-date');
  const title = byId('scene-title');
  const dayLabel = byId('scene-day');
  const worldView = byId('worldview-link');
  const controlsStatus = byId('scene-controls-status') || byId('scene-selection-status');
  if (!container || !countrySelect || !sceneDate || !controls) return;

  const cesiumBase = '/cesium-1.148.1/';
  const layers = [
    { id: null, statusId: 'imagery-status', label: 'True-color imagery' },
    { id: null, statusId: 'hotspot-status', label: 'Thermal anomalies' },
  ];
  const countries = new Map();
  const objectUrls = new Set();
  let viewer = null;
  let generation = 0;
  let resetCamera = null;
  let liveCesium = null;
  let livePoints = [];
  let liveEntities = [];

  function drawLive() {
    const status = byId('firms-map-status');
    if (viewer && liveCesium) {
      for (const entity of liveEntities) viewer.entities.remove(entity);
      liveEntities = livePoints.map(({lon, lat, time}) => viewer.entities.add({
        name: 'FIRMS observation' + (time ? ' · ' + time : ''),
        position: liveCesium.Cartesian3.fromDegrees(lon, lat),
        point: {
          color: liveCesium.Color.fromCssColorString('#43e6ff'),
          outlineColor: liveCesium.Color.fromCssColorString('#061c2b'),
          outlineWidth: 2, pixelSize: 8,
        },
      }));
      viewer.scene.requestRender();
    }
    if (status) status.textContent = !livePoints.length ? '' : viewer
      ? livePoints.length + ' recent observation markers over the independently dated scene.'
      : '3D markers are unavailable here. Recent observations remain in the table.';
  }

  document.addEventListener('wildfire:firms-observations', ({detail}) => {
    if (!selected || detail?.countryCode !== selected.country.code || !Array.isArray(detail.features)) return;
    const [west, south, east, north] = selected.country.bounds;
    livePoints = [];
    for (const row of detail.features) {
      if (livePoints.length >= 1000) break;
      if (row?.geometry?.type !== 'Point' || !Array.isArray(row.geometry.coordinates)) continue;
      const [lon, lat] = row.geometry.coordinates;
      if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < west || lon > east ||
          lat < south || lat > north) continue;
      const time = row.properties?.acquired_at_utc;
      livePoints.push({lon, lat, time: typeof time === 'string' ? time : ''});
    }
    drawLive();
  });
  let activeReplay = null;
  let pending = null;
  let selected = null;
  let configLoading = false;
  let sdkLoading = null;

  const utcToday = () => new Date().toISOString().slice(0, 10);
  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(value + 'T00:00:00Z');
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
      && value <= utcToday();
  }

  function setMode(text) {
    if (mode) mode.textContent = text;
  }

  function setControlsMessage(text) {
    if (controlsStatus) controlsStatus.textContent = text;
  }

  function layerStatus(index, state, message) {
    const node = byId(layers[index].statusId);
    if (node) {
      node.textContent = message;
      node.dataset.state = state;
    }
  }

  function setControlsReady(ready) {
    for (const input of [countrySelect, sceneDate, apply, sample]) {
      if (input) input.disabled = !ready;
    }
  }

  function getDimensions(bounds, maxSize = 1024) {
    const [west, south, east, north] = bounds;
    const ratio = (east - west) / (north - south);
    const width = ratio >= 1 ? maxSize : Math.max(128, Math.round(maxSize * ratio));
    const height = ratio <= 1 ? maxSize : Math.max(128, Math.round(maxSize / ratio));
    return [width, height];
  }

  function imageUrl(layer, scene, maxSize) {
    const [width, height] = maxSize === 1024 && scene.country.size
      ? scene.country.size : getDimensions(scene.country.bounds, maxSize);
    const query = new URLSearchParams({
      SERVICE: 'WMS',
      VERSION: '1.1.1',
      REQUEST: 'GetMap',
      SRS: 'EPSG:4326',
      BBOX: scene.country.bounds.join(','),
      WIDTH: String(width),
      HEIGHT: String(height),
      TIME: scene.day,
      FORMAT: 'image/png',
      STYLES: '',
      TRANSPARENT: 'TRUE',
      LAYERS: layer,
    });
    return 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?' + query;
  }

  function worldviewUrl(scene) {
    const query = new URLSearchParams({
      t: scene.day + 'T12:00:00Z',
      v: scene.country.bounds.join(','),
      l: [layers[1].id, layers[0].id].join(','),
    });
    return 'https://worldview.earthdata.nasa.gov/?' + query;
  }

  function withTimeout(work, onTimeout) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        onTimeout?.();
        reject(new Error('Timed out'));
      }, 18000);
    });
    return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
  }

  function loadCesium() {
    if (window.Cesium) return Promise.resolve(window.Cesium);
    if (sdkLoading) return sdkLoading;
    window.CESIUM_BASE_URL = cesiumBase;
    const script = document.createElement('script');
    script.integrity = 'sha384-rCwNHDfOCOpXXEy1dcQV//KYlPPzHPSgTaRlcwyr7BEGvgdWXDSwDkl/hg8f9oak';
    script.src = cesiumBase + 'Cesium.csp.js';
    const loading = new Promise((resolve, reject) => {
      script.onload = () => window.Cesium ? resolve(window.Cesium) : reject(new Error('Cesium unavailable'));
      script.onerror = () => reject(new Error('Cesium download failed'));
      document.head.append(script);
    });
    sdkLoading = withTimeout(loading).catch((error) => {
      script.remove();
      throw error;
    }).finally(() => {
      sdkLoading = null;
    });
    return sdkLoading;
  }

  function removeViewer() {
    activeReplay = null;
    resetCamera = null;
    if (reset) reset.disabled = true;
    if (viewer && !viewer.isDestroyed()) viewer.destroy();
    viewer = null;
    liveCesium = null;
    liveEntities = [];
  }

  function disposeScene(keepGlobe = false) {
    pending?.abort();
    pending = null;
    if (keepGlobe && viewer && !viewer.isDestroyed()) {
      activeReplay = null;
      resetCamera = null;
      if (reset) reset.disabled = true;
      // Keep the existing WebGL context, but immediately clear stale imagery.
      const stack = viewer.imageryLayers;
      for (let index = stack.length - 1; index >= 1; index--) {
        stack.remove(stack.get(index), true);
      }
      viewer.scene.requestRender();
    } else {
      removeViewer();
    }
    for (const url of objectUrls) URL.revokeObjectURL(url);
    objectUrls.clear();
  }

  function hasVisiblePixels(image) {
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context || !canvas.width || !canvas.height) throw new Error('Unreadable NASA layer');
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let offset = 3; offset < pixels.length; offset += 4) {
      if (pixels[offset] > 0) return true;
    }
    return false;
  }

  async function loadImageAtSize(layer, scene, signal, maxSize) {
    const request = new AbortController();
    const relay = () => request.abort();
    if (signal.aborted) throw new Error('Scene cancelled');
    signal.addEventListener('abort', relay, { once: true });
    let url;
    let keepUrl = false;
    try {
      const response = await withTimeout(
        fetch(imageUrl(layer.id, scene, maxSize), { signal: request.signal }),
        () => request.abort(),
      );
      if (!response.ok || !response.headers.get('content-type')?.startsWith('image/png')) {
        throw new Error('NASA layer did not return a PNG');
      }
      const data = await withTimeout(response.blob(), () => request.abort());
      if (request.signal.aborted) throw new Error('Layer request cancelled');
      url = URL.createObjectURL(data);
      objectUrls.add(url);
      const image = document.createElement('img');
      image.alt = layer.label + ' over ' + scene.country.name + ' on ' + scene.day;
      image.decoding = 'async';
      image.src = url;
      await withTimeout(image.decode());
      if (request.signal.aborted) throw new Error('Layer request cancelled');
      if (!hasVisiblePixels(image)) return { state: 'empty' };
      keepUrl = true;
      return { state: 'available', image, url };
    } finally {
      signal.removeEventListener('abort', relay);
      if (url && !keepUrl && objectUrls.delete(url)) URL.revokeObjectURL(url);
    }
  }

  async function loadImage(layer, scene, signal) {
    // Retrying a smaller tile is useful when a full-size regional PNG is truncated in transit.
    for (const maxSize of [1024, 512]) {
      if (signal.aborted) break;
      try {
        return await loadImageAtSize(layer, scene, signal, maxSize);
      } catch {
        // Keep imagery and hotspot failure states independent.
      }
    }
    return { state: 'unavailable' };
  }

  function updateLayerStatus(assets) {
    const [imagery, hotspots] = assets;
    const imageryMessage = {
      available: 'Available',
      empty: 'No imagery pixels displayed for this date and extent.',
      unavailable: 'Imagery could not be loaded.',
    };
    const hotspotMessage = {
      available: 'Available',
      empty: imagery.state === 'available'
        ? 'No hotspots displayed for this date and extent. This does not mean there were no fires.'
        : 'No hotspots displayed; satellite coverage could not be confirmed.',
      unavailable: 'Hotspot layer could not be loaded.',
    };
    layerStatus(0, imagery.state, imageryMessage[imagery.state]);
    layerStatus(1, hotspots.state, hotspotMessage[hotspots.state]);
  }

  function displayFallback(scene, assets, detail) {
    removeViewer();
    setMode('2D fallback');
    drawLive();
    const region = document.createElement('section');
    region.style.cssText = 'position:absolute;inset:0;overflow:auto;padding:1rem;display:grid;align-content:center;gap:.5rem;background:#101923;color:#eef6ff';
    const note = document.createElement('p');
    const available = assets.filter((asset) => asset.state === 'available');
    note.textContent = detail + (available.length
      ? ' Showing available NASA layers in 2D.'
      : ' No NASA layers were displayed. Check the layer status, or try the sample date.');
    note.setAttribute('role', 'status');
    region.append(note);
    if (available.length) {
      const [width, height] = getDimensions(scene.country.bounds);
      const frame = document.createElement('div');
      frame.style.cssText = 'display:grid;position:relative;margin:auto;background:#15263a;width:min(100%,48rem);max-height:46vh;aspect-ratio:' + width + '/' + height;
      for (const { image } of available) {
        image.style.cssText = 'grid-area:1/1;min-width:0;min-height:0;width:100%;height:100%;object-fit:contain';
        frame.append(image);
      }
      region.append(frame);
    }
    const link = document.createElement('a');
    link.href = worldviewUrl(scene);
    link.textContent = 'Open this date and extent in NASA Worldview';
    link.style.color = '#b9e4ff';
    region.append(link);
    container.replaceChildren(region);
  }

  function makeViewer(Cesium, base) {
    const active = new Cesium.Viewer(container, {
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      baseLayer: new Cesium.ImageryLayer(base),
      terrainProvider: new Cesium.EllipsoidTerrainProvider(),
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      infoBox: false,
      selectionIndicator: false,
      fullscreenButton: false,
      skyBox: false,
      requestRenderMode: true,
      maximumRenderTimeChange: Infinity,
      msaaSamples: 1,
      scene3DOnly: true,
    });
    active.scene.globe.baseColor = Cesium.Color.fromCssColorString('#14253a');
    const fallback = (detail) => queueMicrotask(() => {
      if (viewer !== active) return;
      if (activeReplay) displayFallback(activeReplay.scene, activeReplay.assets, detail);
      else {
        // A candidate is still loading. Let it try a new context after this one is gone.
        removeViewer();
        container.replaceChildren();
      }
    });
    active.canvas.addEventListener('webglcontextlost', () => fallback('The browser lost its 3D context.'), { once: true });
    active.scene.renderError.addEventListener(() => fallback('The 3D renderer stopped.'));
    return active;
  }

  async function render3D(Cesium, scene, assets, run) {
    const rectangle = Cesium.Rectangle.fromDegrees(...scene.country.bounds);
    const providers = await Promise.all(assets.map(async (asset) => {
      if (asset.state !== 'available') return null;
      return withTimeout(Cesium.SingleTileImageryProvider.fromUrl(asset.url, {
        rectangle,
        credit: new Cesium.Credit('NASA Earthdata GIBS · VIIRS/NOAA-20'),
      }));
    }));
    if (run !== generation) return;
    if (!viewer) {
      // A transparent globe-wide base prevents a regional tile from being stretched
      // outside its extent as Cesium's special bottommost layer.
      const transparent = document.createElement('canvas');
      transparent.width = transparent.height = 1;
      const base = await withTimeout(Cesium.SingleTileImageryProvider.fromUrl(transparent.toDataURL()));
      if (run !== generation) return;
      container.replaceChildren();
      viewer = makeViewer(Cesium, base);
    }
    const active = viewer;
    for (const provider of providers) {
      if (provider) active.imageryLayers.addImageryProvider(provider);
    }
    activeReplay = { scene, assets };
    resetCamera = () => active.camera.setView({ destination: rectangle });
    resetCamera();
    active.scene.requestRender();
    if (reset) reset.disabled = false;
    liveCesium = Cesium;
    drawLive();
    setMode('3D globe · no elevation');
  }

  async function renderScene(scene) {
    const run = ++generation;
    const changed = !selected || selected.country.code !== scene.country.code || selected.day !== scene.day;
    selected = scene;
    disposeScene(true);
    if (changed) {
      livePoints = [];
      drawLive();
    }
    document.dispatchEvent(new CustomEvent('wildfire:scene', {detail:{countryCode:scene.country.code, date:scene.day, bounds:scene.country.bounds}}));
    const controller = new AbortController();
    pending = controller;
    if (!viewer) container.replaceChildren();
    if (title) title.textContent = scene.country.scene_name || scene.country.name + ' pilot extent';
    if (dayLabel) {
      dayLabel.textContent = scene.day + ' UTC';
      dayLabel.dateTime = scene.day;
    }
    if (worldView) {
      worldView.href = worldviewUrl(scene);
      worldView.hidden = false;
    }
    setMode('Loading dated NASA layers');
    if (retry) retry.disabled = true;
    layers.forEach((_, index) => layerStatus(index, 'loading', 'Loading'));
    const [Cesium, assets] = await Promise.all([
      loadCesium().catch(() => null),
      Promise.all(layers.map((layer) => loadImage(layer, scene, controller.signal))),
    ]);
    if (run !== generation) return;
    updateLayerStatus(assets);
    try {
      if (!Cesium) throw new Error('Cesium unavailable');
      if (!assets.some((asset) => asset.state === 'available')) {
        displayFallback(scene, assets, 'The selected date and extent have no displayable NASA layers.');
        return;
      }
      await render3D(Cesium, scene, assets, run);
    } catch {
      if (run === generation) displayFallback(scene, assets, '3D rendering is unavailable.');
    } finally {
      if (run === generation && retry) retry.disabled = false;
    }
  }

  function normalizeCountry(country) {
    const bounds = country?.bounds;
    if (!/^[A-Z]{2}$/.test(country?.code) || typeof country.name !== 'string' || !country.name
      || !Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite)
      || !validDate(country.verified_date)) return null;
    const [west, south, east, north] = bounds;
    if (west < -180 || east > 180 || south < -90 || north > 90 || east <= west || north <= south) return null;
    const size = Array.isArray(country.size) && country.size.length === 2
      && country.size.every((value) => Number.isInteger(value) && value >= 128 && value <= 1024)
      ? country.size : null;
    return {
      code: country.code, name: country.name, bounds, size, verified_date: country.verified_date,
      scene_name: typeof country.scene_name === 'string' ? country.scene_name : '',
    };
  }

  function selectedCountry() {
    return countries.get(countrySelect.value);
  }

  function applySelection() {
    const country = selectedCountry();
    sceneDate.max = utcToday();
    if (!country || !validDate(sceneDate.value)) {
      sceneDate.setCustomValidity('Choose a valid UTC acquisition date on or before today.');
      sceneDate.reportValidity();
      return;
    }
    sceneDate.setCustomValidity('');
    setControlsMessage('');
    void renderScene({ country, day: sceneDate.value });
  }

  async function loadCoverage() {
    if (configLoading) return;
    configLoading = true;
    setControlsReady(false);
    setMode('Loading verified country extents');
    if (retry) retry.disabled = true;
    try {
      const controller = new AbortController();
      const response = await withTimeout(
        fetch('/api/v1/map-coverage', { signal: controller.signal }),
        () => controller.abort(),
      );
      if (!response.ok) throw new Error('Country coverage unavailable');
      const data = await withTimeout(response.json(), () => controller.abort());
      const imageryLayer = data?.imagery_layer;
      const hotspotLayer = data?.hotspot_layer;
      const validLayer = (layer) => typeof layer === 'string' && /^[A-Za-z0-9_]+$/.test(layer);
      const rows = Array.isArray(data?.countries) ? data.countries.map(normalizeCountry).filter(Boolean) : [];
      if (!validLayer(imageryLayer) || !validLayer(hotspotLayer) || !rows.length) {
        throw new Error('Country coverage metadata is invalid');
      }
      layers[0].id = imageryLayer;
      layers[1].id = hotspotLayer;
      countries.clear();
      countrySelect.replaceChildren();
      for (const row of rows) {
        if (countries.has(row.code)) continue;
        countries.set(row.code, row);
        const option = document.createElement('option');
        option.value = row.code;
        option.textContent = row.name;
        countrySelect.append(option);
      }
      countrySelect.value = countries.has('IN') ? 'IN' : rows[0].code;
      sceneDate.max = utcToday();
      sceneDate.value = selectedCountry().verified_date;
      setControlsReady(true);
      applySelection();
    } catch {
      setMode('Country coverage unavailable');
      setControlsMessage('Verified country extents could not be loaded. Use Retry map to try again.');
      layers.forEach((_, index) => layerStatus(index, 'unavailable', 'Waiting for verified country extents.'));
      if (retry) retry.disabled = false;
    } finally {
      configLoading = false;
    }
  }

  controls.addEventListener('submit', (event) => {
    event.preventDefault();
    applySelection();
  });
  countrySelect.addEventListener('change', () => {
    const country = selectedCountry();
    if (country) sceneDate.value = country.verified_date;
    sceneDate.setCustomValidity('');
    setControlsMessage('Select Load scene to load this country and acquisition date.');
  });
  sceneDate.addEventListener('input', () => {
    sceneDate.max = utcToday();
    sceneDate.setCustomValidity('');
  });
  sample?.addEventListener('click', () => {
    const country = selectedCountry();
    if (!country) return;
    sceneDate.value = country.verified_date;
    applySelection();
  });
  retry?.addEventListener('click', () => {
    if (selected) void renderScene(selected);
    else void loadCoverage();
  });
  reset?.addEventListener('click', () => resetCamera?.());
  window.addEventListener('pagehide', () => {
    generation += 1;
    disposeScene();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && selected) void renderScene(selected);
  });
  void loadCoverage();
})();
