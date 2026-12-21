/* Historical NASA GIBS replay. No credentials, terrain or live-data claims. */
(() => {
  'use strict';

  const container = document.getElementById('globe');
  const retry = document.getElementById('retry-globe');
  const reset = document.getElementById('reset-globe');
  const mode = document.getElementById('globe-mode');
  const layers = [
    ['VIIRS_NOAA20_CorrectedReflectance_TrueColor', 'imagery-status', 'True-color imagery'],
    ['VIIRS_NOAA20_Thermal_Anomalies_375m_All', 'hotspot-status', 'Thermal anomalies'],
  ];
  if (!container) return;

  const bounds = [-119.5, 33.5, -117, 34.75];
  const day = '2025-01-08';
  const cesiumBase = 'https://cdn.jsdelivr.net/npm/cesium@1.148.1/Build/Cesium/';
  const worldView = 'https://worldview.earthdata.nasa.gov/?t=2025-01-08-T21%3A01%3A39Z&v=-119.5%2C33.5%2C-117%2C34.75&l=VIIRS_NOAA20_Thermal_Anomalies_375m_All%2CVIIRS_NOAA20_CorrectedReflectance_TrueColor';
  let viewer = null;
  let generation = 0;
  let resetCamera = null;

  function layerStatus(index, state) {
    const node = document.getElementById(layers[index][1]);
    if (node) {
      node.textContent = state;
      node.dataset.state = state.toLowerCase();
    }
  }

  function setMode(text) {
    if (mode) mode.textContent = text;
  }

  function imageUrl(layer) {
    const query = new URLSearchParams({
      SERVICE: 'WMS',
      VERSION: '1.1.1',
      REQUEST: 'GetMap',
      SRS: 'EPSG:4326',
      BBOX: bounds.join(','),
      WIDTH: '1024',
      HEIGHT: '512',
      TIME: day,
      FORMAT: 'image/png',
      STYLES: '',
      TRANSPARENT: 'TRUE',
      LAYERS: layer,
    });
    return 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?' + query;
  }

  function withTimeout(work) {
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Timed out')), 15000);
    });
    return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
  }

  function loadCesium() {
    if (window.Cesium) return Promise.resolve(window.Cesium);
    window.CESIUM_BASE_URL = cesiumBase;
    const script = document.createElement('script');
    script.src = cesiumBase + 'Cesium.js';
    const loading = new Promise((resolve, reject) => {
      script.onload = () => window.Cesium ? resolve(window.Cesium) : reject(new Error('Cesium unavailable'));
      script.onerror = () => reject(new Error('Cesium download failed'));
      document.head.append(script);
    });
    return withTimeout(loading).catch((error) => {
      script.remove();
      throw error;
    });
  }

  function removeViewer() {
    resetCamera = null;
    if (reset) reset.disabled = true;
    if (viewer && !viewer.isDestroyed()) viewer.destroy();
    viewer = null;
  }

  function fallbackImage(layer, title) {
    const image = document.createElement('img');
    image.alt = title + ' for Los Angeles on January 8, 2025';
    image.decoding = 'async';
    const loading = new Promise((resolve, reject) => {
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('NASA image unavailable'));
      image.src = imageUrl(layer);
    });
    return withTimeout(loading);
  }

  async function displayFallback(run, detail) {
    if (run !== generation) return;
    removeViewer();
    setMode('2D fallback');
    const region = document.createElement('section');
    region.style.cssText = 'position:absolute;inset:0;overflow:auto;padding:1rem;display:grid;align-content:center;gap:.5rem;background:#101923;color:#eef6ff';
    const note = document.createElement('p');
    note.textContent = detail + ' Showing a 2D view when NASA layers are available.';
    note.setAttribute('role', 'status');
    const frame = document.createElement('div');
    frame.style.cssText = 'position:relative;aspect-ratio:2;max-width:64rem;width:100%;margin:auto;background:#15263a';
    const link = document.createElement('a');
    link.href = worldView;
    link.textContent = 'Open this date and region in NASA Worldview';
    link.style.color = '#b9e4ff';
    region.append(note, frame, link);
    container.replaceChildren(region);
    const imageSlots = layers.map((_, index) => {
      layerStatus(index, 'Loading');
      const slot = document.createElement('div');
      slot.style.cssText = 'position:absolute;inset:0';
      frame.append(slot);
      return slot;
    });
    const results = await Promise.all(layers.map(async ([layer, , title], index) => {
      try {
        const image = await fallbackImage(layer, title);
        if (run !== generation) return false;
        image.style.cssText = 'width:100%;height:100%;display:block;object-fit:contain';
        imageSlots[index].append(image);
        layerStatus(index, 'Available');
        return true;
      } catch {
        if (run === generation) layerStatus(index, 'Unavailable');
        return false;
      }
    }));
    if (run !== generation) return;
    if (!results.some(Boolean)) {
      frame.hidden = true;
      note.textContent = detail + ' Neither NASA layer loaded. This does not indicate an absence of fire.';
    }
    if (retry) retry.disabled = false;
  }

  async function initialize() {
    const run = ++generation;
    removeViewer();
    container.replaceChildren();
    setMode('Loading 3D replay');
    if (retry) retry.disabled = true;
    layers.forEach((_, index) => layerStatus(index, 'Loading'));
    try {
      const Cesium = await loadCesium();
      if (run !== generation) return;
      const rectangle = Cesium.Rectangle.fromDegrees(...bounds);
      // An explicit transparent globe-wide base prevents the first real GIBS tile
      // from being stretched past the boundary as Cesium's special base layer.
      const transparent = document.createElement('canvas');
      transparent.width = transparent.height = 1;
      const base = await Cesium.SingleTileImageryProvider.fromUrl(transparent.toDataURL());
      if (run !== generation) return;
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
      });
      viewer = active;
      active.scene.globe.baseColor = Cesium.Color.fromCssColorString('#14253a');
      resetCamera = () => active.camera.setView({ destination: rectangle });
      resetCamera();
      if (reset) reset.disabled = false;
      setMode('3D globe · no elevation');
      active.canvas.addEventListener('webglcontextlost', () => {
        if (viewer === active) void displayFallback(++generation, 'The browser lost its 3D context.');
      }, { once: true });
      active.scene.renderError.addEventListener(() => {
        queueMicrotask(() => {
          if (viewer === active) void displayFallback(++generation, 'The 3D renderer stopped.');
        });
      });
      await Promise.all(layers.map(async ([layer], index) => {
        try {
          const provider = await withTimeout(Cesium.SingleTileImageryProvider.fromUrl(imageUrl(layer), {
            rectangle,
            credit: new Cesium.Credit('NASA Earthdata GIBS · VIIRS/NOAA-20'),
          }));
          if (run !== generation) return;
          // Preserve z-order even if the hotspot image resolves first.
          active.imageryLayers.addImageryProvider(provider, index === 0 ? 1 : undefined);
          layerStatus(index, 'Available');
          active.scene.requestRender();
        } catch {
          if (run === generation) layerStatus(index, 'Unavailable');
        }
      }));
      if (run === generation && retry) retry.disabled = false;
    } catch {
      await displayFallback(run, '3D rendering is unavailable.');
    }
  }

  retry?.addEventListener('click', () => void initialize());
  reset?.addEventListener('click', () => resetCamera?.());
  window.addEventListener('pagehide', () => {
    generation += 1;
    removeViewer();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) void initialize();
  });
  void initialize();
})();
