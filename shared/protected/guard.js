(()=>{
  const modulePath=location.pathname.match(/^\/platform\/projects\/(01-wildfire|02-agriculture|03-flood|04-coastal|05-urban-heat|06-air-quality|08-water|09-landslide|13-glacier|15-dust|16-ocean|17-solar|20-urban-growth)$/);
  if(modulePath && !document.querySelector('#source-page')){
    document.body.replaceChildren();
    location.replace('/workspace?project='+modulePath[1]);
    return;
  }
  const previewPath=location.pathname.match(/^\/platform\/projects\/([0-9]{2}-[a-z0-9-]+)$/);
  if(previewPath && !document.querySelector('#source-page')){
    const hdr=document.querySelector('#workspace > header');
    if(hdr)hdr.textContent='Synthetic preview route · Live status: UNKNOWN · No fabricated data';
  }
  let timer;
  const ctrl=new AbortController();
  const leave=()=>{document.body.replaceChildren();location.replace('/')};
  async function check(){
    try{
      const r=await fetch('/api/session',{cache:'no-store',redirect:'error',signal:ctrl.signal});
      if(r.status===401||r.status===403)return leave();
      if(!r.ok)return;
      const {expires}=await r.json();
      if(!Number.isSafeInteger(expires)||expires<=Date.now())return leave();
      clearTimeout(timer);
      timer=setTimeout(leave,expires-Date.now());
    }catch{}
  }
  window.addEventListener('focus',check);
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
  window.addEventListener('pagehide',()=>{ctrl.abort();clearTimeout(timer);document.body.replaceChildren()});
  check();
})();
