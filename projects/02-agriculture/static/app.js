(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const globe=$('globe'), load=$('load'), status=$('status');
  let preset, pending, revision=0, expiry, demo=false;
  let expiresAt=0, generation=0, viewer, loader, mapTimer;
  const retry=$('retry-map');
  function disposeMap(){
    generation++;
    clearTimeout(mapTimer);
    if(loader){
      loader.onload=loader.onerror=null;
      loader.remove();
      loader=null;
    }
    const old=viewer;
    viewer=null;
    if(old&&!old.isDestroyed())old.destroy();
    globe.replaceChildren();
    globe.hidden=$('flat').hidden=retry.hidden=true;
    $('map-status').textContent='Map inactive.';
  }
  function mountMap(selected){
    disposeMap();
    const id=generation;
    const current=()=>id===generation;
    const set=text=>{if(current())$('map-status').textContent=text;};
    const failure=()=>{
      if(!current())return;
      disposeMap();
      $('flat').hidden=retry.hidden=false;
      $('map-status').textContent='2D regional locator. 3D unavailable.';
    };
    set('Loading regional locator...');
    mapTimer=setTimeout(failure,20000);
    window.CESIUM_BASE_URL='/cesium-1.148.1/';
    const script=loader=document.createElement('script');
    script.integrity='sha384-rCwNHDfOCOpXXEy1dcQV//KYlPPzHPSgTaRlcwyr7BEGvgdWXDSwDkl/hg8f9oak';
    script.src=window.CESIUM_BASE_URL+'Cesium.csp.js';
    script.onerror=failure;
    const start=async()=>{
      if(!current())return;
      try {
        const C=window.Cesium;
        const rectangle=C.Rectangle.fromDegrees(...selected.bounds);
        globe.hidden=false;
        const view=viewer=new C.Viewer(globe,{skyBox:false,baseLayer:false,baseLayerPicker:false,geocoder:false,
          terrainProvider:new C.EllipsoidTerrainProvider(),animation:false,timeline:false,
          sceneModePicker:false,homeButton:false,navigationHelpButton:false,fullscreenButton:false,
          selectionIndicator:false,infoBox:false,requestRenderMode:true,scene3DOnly:true,msaaSamples:1,showRenderLoopErrors:false});
        const fail=()=>queueMicrotask(failure);
        view.scene.renderError.addEventListener(fail);
        view.canvas.addEventListener('webglcontextlost',fail,{once:true});
        view.entities.add({position:C.Cartesian3.fromDegrees(selected.lon,selected.lat),
          point:{pixelSize:12,color:C.Color.AQUAMARINE,outlineColor:C.Color.BLACK,outlineWidth:2},
          name:'NASA POWER regional grid query'});
        view.camera.setView({destination:rectangle});
        view.scene.requestRender();
        if(demo){clearTimeout(mapTimer);set('3D Nagpur marker · offline demo · no satellite imagery.');return;}
        set('3D globe ready. Loading the dated satellite backdrop…');
        try {
          const query=new URLSearchParams({SERVICE:'WMS',VERSION:'1.1.1',REQUEST:'GetMap',SRS:'EPSG:4326',
            BBOX:selected.bounds.join(','),WIDTH:'512',HEIGHT:'384',TIME:'2024-08-01',FORMAT:'image/png',
            STYLES:'',TRANSPARENT:'TRUE',LAYERS:'VIIRS_NOAA20_CorrectedReflectance_TrueColor'});
          const tile=await C.SingleTileImageryProvider.fromUrl('https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?'+query,
            {rectangle,credit:new C.Credit('NASA Earthdata GIBS · NOAA-20 VIIRS')});
          if(!current()||view.isDestroyed())return;
          // A transparent global layer prevents Cesium extending the regional image beyond its bounds.
          const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
          const base=await C.SingleTileImageryProvider.fromUrl(canvas.toDataURL());
          if(!current()||view.isDestroyed())return;
          view.imageryLayers.addImageryProvider(base);
          view.imageryLayers.addImageryProvider(tile);
          view.scene.requestRender();
          clearTimeout(mapTimer);
          set('3D globe ready · NASA GIBS context · 1 August 2024.');
        } catch {
          if(!current())return;
          clearTimeout(mapTimer);
          retry.hidden=false;
          set('3D marker ready. NASA GIBS imagery is unavailable.');
        }
      } catch {failure();}
    };
    if(window.Cesium)void start();
    else {script.onload=start;document.head.append(script);}
  }
  retry.addEventListener('click',()=>{if(preset&&checkAccess())mountMap(preset);});
  const base='/api/p02-agriculture/';
  const yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);
  $('start').max=$('end').max=yesterday;
  function clear(message,signOut=false){
    revision++;
    pending?.abort();
    pending=null;
    if(signOut){
      preset=null;
      demo=false;
      expiresAt=0;
      clearTimeout(expiry);
      disposeMap();
      $('mode').textContent='';
    }
    load.disabled=!preset;
    $('results').hidden=true;
    $('rows').replaceChildren();
    status.textContent=message;
  }
  async function request(path,render){
    const id=revision;
    const controller=pending=new AbortController();
    load.disabled=true;
    const timer=setTimeout(()=>{if(id===revision)clear('Request timed out. Try again.');},19000);
    try{
      const r=await fetch(base+path,{signal:controller.signal,credentials:'same-origin',cache:'no-store',redirect:'error'});
      if(id!==revision)return;
      if([401,403].includes(r.status))return clear('Sign in to the application to continue.',true);
      if(r.status===422)return clear('Choose 1–90 historical UTC dates.');
      if(!r.ok)throw Error();
      const data=await r.json();
      if(id===revision&&checkAccess())render(data);
    }catch{
      if(id===revision)clear('Regional weather unavailable. Retry or reload the module.');
    }finally{
      clearTimeout(timer);
      if(id===revision){pending=null;load.disabled=!preset;}
    }
  }
  function checkAccess(){
    if(demo||expiresAt>Date.now())return true;
    clear('Session expired. Sign in again.',true);
    return false;
  }
  function scheduleExpiry(){
    if(!checkAccess()||demo)return;
    expiry=setTimeout(scheduleExpiry,Math.min(expiresAt-Date.now(),2147483647));
  }
  function init(deadline){
    clear('Checking regional access...',true);
    demo=deadline===undefined&&document.documentElement.dataset.preview==='synthetic';
    if(!demo){
      if(!Number.isSafeInteger(deadline)||deadline<=Date.now())
        return clear('Sign in to the application.',true);
      expiresAt=deadline;
      scheduleExpiry();
    }
    return request('presets',data=>{
      const p=data.presets?.[0];
      if(p?.id!=='nagpur'||p.lat!==21.1458||p.lon!==79.0882||
        JSON.stringify(p.bounds)!=='[78.2,20.5,80,22]'||data.synthetic!==demo)throw Error();
      preset=p;
      $('mode').textContent=demo?'Synthetic offline demo · no live observations':'Regional weather · NASA POWER';
      status.textContent='Choose dates and load observations.';
      mountMap(p);
    });
  }
  window.addEventListener('pagehide',()=>clear('Session ended.',true));
  window.addEventListener('pageshow',e=>{
    if(e.persisted){
      init();
      window.dispatchEvent(new Event('cortex:p02-ready'));
    }
  });
  // App shell supplies lifecycle notifications only. The server enforces access.
  window.addEventListener('cortex:session',({detail})=>{
    if(!detail)return clear('Sign in to the application.',true);
    init(detail.expiresAtMs??null);
  });
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&expiresAt)checkAccess();
  });
  $('weather').addEventListener('input',()=>{if(preset)clear('Dates changed. Load observations again.');});
  $('weather').addEventListener('submit',event=>{
    event.preventDefault();
    if(!preset||pending||!checkAccess())return;
    const start=$('start').value,end=$('end').value;
    const days=(Date.parse(end)-Date.parse(start))/86400000+1;
    if(!Number.isInteger(days)||days<1||days>90||end>yesterday||start<'1981-01-01')
      return clear('Choose 1–90 historical UTC dates.');
    clear('Loading daily observations…');
    const q=new URLSearchParams({preset:preset.id,start,end});
    request('weather?'+q,data=>{
      const rows=data.observations;
      if(data.preset?.id!==preset.id||data.preset.lat!==preset.lat||data.preset.lon!==preset.lon||
         data.start!==start||data.end!==end||data.source!=='NASA POWER'||data.synthetic!==demo||
         data.time_standard!=='UTC'||data.units?.temperature_c!=='°C'||data.units?.rainfall_mm!=='mm/day'||
         !Array.isArray(rows)||rows.length!==days)throw Error();
      const fragment=document.createDocumentFragment();
      let available=0;
      rows.forEach((row,i)=>{
        if(row.date!==new Date(Date.parse(start)+i*86400000).toISOString().slice(0,10)||
          ![row.temperature_c,row.rainfall_mm].every(v=>v===null||Number.isFinite(v))||row.rainfall_mm<0)throw Error();
        if(row.temperature_c!==null||row.rainfall_mm!==null)available++;
        const tr=document.createElement('tr');
        for(const value of [row.date,row.temperature_c,row.rainfall_mm]){
          const td=document.createElement('td');td.textContent=value??'Unavailable';tr.append(td);
        }
        fragment.append(tr);
      });
      $('rows').append(fragment);
      $('results').hidden=false;
      status.textContent=available+' of '+days+' days include measurements.';
    });
  });
  init();
  window.dispatchEvent(new Event('cortex:p02-ready'));
})();
