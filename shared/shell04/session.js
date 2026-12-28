// The trusted shell owns one Supabase subscription. Never pass the session object to modules.
function bindSession(auth,target=window,now=Date.now){
  let current, timer, closed=false, epoch=0, scope=new AbortController();
  function reset(){
    clearTimeout(timer);
    scope.abort();
    scope=new AbortController();
    current=null;
    target.dispatchEvent(new CustomEvent('cortex:session',{detail:null}));
  }
  function update(event,session){
    if(closed)return;
    const id=session?.user?.id;
    const end=typeof session?.expires_at==='number'?session.expires_at*1000:0;
    if(event==='SIGNED_OUT'||typeof id!=='string'||!id.trim()||session.user.is_anonymous!==false||
       !Number.isSafeInteger(end)||end<=now())return reset();
    if(current?.id!==id||current.end<=now()){reset();epoch++;}
    current={id,end};
    clearTimeout(timer);
    function check(){
      if(!current)return;
      const left=current.end-now();
      if(left<=0)return reset();
      timer=setTimeout(check,Math.min(left,2147483647));
    }
    check();
    if(current)target.dispatchEvent(new CustomEvent('cortex:session',{detail:Object.freeze({expiresAtMs:end,identityVersion:epoch})}));
  }
  const subscription=auth?.onAuthStateChange(update)?.data?.subscription;
  if(!subscription){closed=true;reset();}
  function close(){
    closed=true;
    reset();
    subscription?.unsubscribe();
  }
  target.addEventListener('pagehide',close,{once:true});
  return {close,get signal(){return scope.signal},active:()=>!!current&&current.end>now()};
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
if(document.documentElement.dataset.shell==='offline'){
  // A preview never participates in the signed-in transport.
  window.addEventListener('cortex:session',e=>e.stopImmediatePropagation(),true);
}
