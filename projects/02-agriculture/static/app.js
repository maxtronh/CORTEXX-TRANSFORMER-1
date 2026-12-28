(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const globe=$('globe'), load=$('load'), status=$('status');
  let preset, pending;
  async function mountMap(selected) {
    const set=(text)=>{$('map-status').textContent=text;};
    const failure=()=>{globe.hidden=true;set('3D unavailable. The weather table and NASA Worldview link still work.');};
    window.CESIUM_BASE_URL='https://cdn.jsdelivr.net/npm/cesium@1.148.1/Build/Cesium/';
    const script=document.createElement('script');
    script.src=window.CESIUM_BASE_URL+'Cesium.js';
    script.onerror=failure;
    script.onload=async()=>{
      try {
        const C=window.Cesium;
        const rectangle=C.Rectangle.fromDegrees(...selected.bounds);
        globe.hidden=false;
        const view=new C.Viewer(globe,{baseLayer:false,baseLayerPicker:false,geocoder:false,
          terrainProvider:new C.EllipsoidTerrainProvider(),animation:false,timeline:false,
          sceneModePicker:false,homeButton:false,navigationHelpButton:false,fullscreenButton:false,
          infoBox:false,requestRenderMode:true,scene3DOnly:true,msaaSamples:1,showRenderLoopErrors:false});
        const fail=()=>queueMicrotask(()=>{if(!view.isDestroyed())view.destroy();failure();});
        view.scene.renderError.addEventListener(fail);
        view.canvas.addEventListener('webglcontextlost',fail,{once:true});
        view.entities.add({position:C.Cartesian3.fromDegrees(selected.lon,selected.lat),
          point:{pixelSize:12,color:C.Color.AQUAMARINE,outlineColor:C.Color.BLACK,outlineWidth:2},
          name:'NASA POWER regional grid query'});
        view.camera.setView({destination:rectangle});
        view.scene.requestRender();
        set('3D globe ready. Loading the dated satellite backdrop…');
        try {
          const query=new URLSearchParams({SERVICE:'WMS',VERSION:'1.1.1',REQUEST:'GetMap',SRS:'EPSG:4326',
            BBOX:selected.bounds.join(','),WIDTH:'512',HEIGHT:'384',TIME:'2024-08-01',FORMAT:'image/png',
            STYLES:'',TRANSPARENT:'TRUE',LAYERS:'VIIRS_NOAA20_CorrectedReflectance_TrueColor'});
          const tile=await C.SingleTileImageryProvider.fromUrl('https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?'+query,
            {rectangle,credit:new C.Credit('NASA Earthdata GIBS · NOAA-20 VIIRS')});
          if(view.isDestroyed())return;
          // A transparent global layer prevents Cesium extending the regional image beyond its bounds.
          const canvas=document.createElement('canvas');canvas.width=canvas.height=1;
          const base=await C.SingleTileImageryProvider.fromUrl(canvas.toDataURL());
          if(view.isDestroyed())return;
          view.imageryLayers.addImageryProvider(base);
          view.imageryLayers.addImageryProvider(tile);
          view.scene.requestRender();
          set('3D globe ready · NASA GIBS context · 1 August 2024.');
        } catch {if(!view.isDestroyed())set('3D marker ready; NASA GIBS imagery is unavailable.');}
      } catch {failure();}
    };
    document.head.append(script);
  }
  const today=new Date().toISOString().slice(0,10);
  $('start').max=$('end').max=today;
  fetch('/api/v1/presets').then(r=>{if(!r.ok)throw Error();return r.json();}).then(data=>{
    preset=data.presets.find(p=>p.id==='nagpur');if(!preset)throw Error();
    load.disabled=false;status.textContent='Choose dates and load observations.';void mountMap(preset);
  }).catch(()=>{status.textContent='Regional preset unavailable.';});
  $('weather').addEventListener('submit',async event=>{
    event.preventDefault(); if(!preset||pending)return;
    pending=true;load.disabled=true;$('results').hidden=true;$('rows').replaceChildren();
    status.textContent='Loading NASA POWER…';
    try {
      const q=new URLSearchParams({preset:preset.id,start:$('start').value,end:$('end').value});
      const r=await fetch('/api/v1/weather?'+q,{signal:AbortSignal.timeout(17000)});
      const data=await r.json();
      if(!r.ok)throw Error(r.status===422?'Choose 1–90 valid historical UTC dates.':'NASA POWER could not be loaded.');
      for(const row of data.observations){
        const tr=document.createElement('tr');
        for(const value of [row.date,row.temperature_c,row.rainfall_mm]){
          const td=document.createElement('td');td.textContent=value??'Unavailable';tr.append(td);
        }
        $('rows').append(tr);
      }
      $('results').hidden=!data.observations.length;
      const n=data.observations.filter(r=>r.temperature_c!==null||r.rainfall_mm!==null).length;
      status.textContent=n+' of '+data.observations.length+' days include measurements.';
    } catch(e){status.textContent=e?.message||'Weather data unavailable.';}
    finally{pending=false;load.disabled=false;}
  });
})();
