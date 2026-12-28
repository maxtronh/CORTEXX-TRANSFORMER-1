const el=id=>document.getElementById(id);
const SOURCE_INFO={
  '01-wildfire':{section:'wildfire',title:'Wildfire · India'},
  '02-agriculture':{section:'agriculture',title:'Agriculture · Nagpur'},
  '03-flood':{section:'flood',title:'Flood context · Nagpur rainfall'},
  '04-coastal':{section:'coastal',title:'Coastal context · NOAA US tide'},
  '05-urban-heat':{section:'urban-heat',title:'Urban heat context · Nagpur skin temperature'},
  '06-air-quality':{section:'air-quality',title:'Air quality context · Nagpur AOD'},
  '08-water':{section:'water',title:'Water extent · Nagpur OPERA DSWx-HLS'},
  '09-landslide':{section:'landslide',title:'Landslide context · Western Ghats rainfall'},
  '13-glacier':{section:'glacier',title:'Glacier & snow context · Gangotri'},
  '15-dust':{section:'dust',title:'Dust context · Jaisalmer column AOD'},
  '16-ocean':{section:'ocean',title:'Ocean sea-level departure · NOAA MSL'},
  '17-solar':{section:'solar',title:'Solar context · Bhadla daily GHI'},
  '20-urban-growth':{section:'urban-growth',title:'Land cover context · Nagpur WorldCover'}
};
const ARCHIVE_SLUGS=['02-agriculture','03-flood','04-coastal','05-urban-heat','06-air-quality','08-water','09-landslide','13-glacier','15-dust','16-ocean','17-solar','20-urban-growth'];
const slug=location.pathname==='/workspace'
  ? new URLSearchParams(location.search).get('project')
  : location.pathname.split('/').pop();
const focused=Object.prototype.hasOwnProperty.call(SOURCE_INFO,slug);
const heading=document.querySelector('main h1');
const banner=document.querySelector('#workspace > header');
if(banner)banner.textContent='01–06, 08–09, 13, 15–17, 20 · Live & verified source modules / Remaining modules · Unknown live status & synthetic previews';

const controller=new AbortController();
window.addEventListener('pagehide',()=>controller.abort());

if(el('terrain-standalone')){
  run('terrain-status','terrain-grid',t=>{
    if(el('terrain-status'))el('terrain-status').textContent=t.dem+' · '+t.region+' ('+t.span_km+' km, '+t.spacing_m+' m, '+t.elevation_range_m[0]+'–'+t.elevation_range_m[1]+' m '+t.datum+')';
    if(window.CortexGeo3D){
      window.CortexGeo3D.mount(el('terrain-standalone'),{mode:'elevation',terrain:t,label:'Western Ghats 18.2450° N, 73.6825° E · 6.016 km square only',preferWebGL:true});
    }
  });
}

if(location.hostname==='127.0.0.1'&&location.port==='8045'){
  for(const a of document.querySelectorAll('.preview-link[data-preview-slug]')){
    a.href='http://127.0.0.1:8044/platform/projects/'+a.dataset.previewSlug;
    a.target='_blank';
    a.rel='noopener';
  }
}

if(focused){
  const link=document.querySelector('nav a[href="/platform/projects/'+slug+'"]');
  if(link)link.setAttribute('aria-current','page');
  document.title=heading.textContent=SOURCE_INFO[slug].title;
  const home=document.createElement('a');
  home.href='/workspace';
  home.className='back-link';
  home.textContent='All sources and database';
  heading.after(home);
  const keep=SOURCE_INFO[slug].section;
  for(const sec of document.querySelectorAll('#source-page > section')){
    if(sec.id!==keep)sec.remove();
  }
}

function table(id,heads,rows){
  const host=el(id);
  if(!host)return;
  const t=document.createElement('table');
  [heads,...rows].forEach((row,i)=>{
    const tr=t.insertRow();
    row.forEach((v,col)=>{
      const c=document.createElement(i&&col?'td':'th');
      if(i&&!col)c.scope='row';
      if(!i)c.scope='col';
      c.textContent=v??'Missing';
      tr.append(c);
    });
  });
  host.replaceChildren(t);
}

async function run(id,path,paint,onFail){
  const reqCtrl=new AbortController();
  const onAbort=()=>reqCtrl.abort();
  controller.signal.addEventListener('abort',onAbort,{once:true});
  const timer=setTimeout(()=>reqCtrl.abort(),15000);
  try{
    const res=await fetch('/api/'+path,{signal:reqCtrl.signal,redirect:'error',cache:'no-store',method:path==='firms'?'POST':'GET'});
    if(res.status===401)return location.replace('/');
    if(res.status===429){
      const retry=res.headers.get('Retry-After')||'30';
      if(el(id))el(id).textContent='Rate limit reached · retry after '+retry+'s.';
      if(onFail)onFail('rate_limit');
      return;
    }
    if(res.status===404&&(path.startsWith('archive')||path.startsWith('live/')||path==='terrain-grid')){
      if(el(id))el(id).textContent='Endpoint (/api/'+path+') unavailable · no synthetic fallback.';
      if(onFail)onFail('not_found');
      return;
    }
    if(!res.ok)throw Error();
    const data=path==='gibs'?await res.blob():await res.json();
    if(!controller.signal.aborted)paint(data,res);
  }catch{
    if(!controller.signal.aborted){
      if(el(id))el(id).textContent=reqCtrl.signal.aborted?'Request timed out · no substitute data.':'Unavailable · no substitute data.';
      if(onFail)onFail(reqCtrl.signal.aborted?'timeout':'error');
    }
  }finally{
    clearTimeout(timer);
    controller.signal.removeEventListener('abort',onAbort);
  }
}

function addMeta(dl,pairs){
  if(!dl)return;
  dl.replaceChildren();
  for(const [k,v] of pairs){
    const dt=document.createElement('dt');dt.textContent=k;
    const dd=document.createElement('dd');
    if(typeof v==='string'&&/^https:\/\//.test(v)){
      const a=document.createElement('a');a.href=v;a.target='_blank';a.rel='noopener noreferrer';a.textContent=v;dd.append(a);
    }else dd.textContent=v;
    dl.append(dt,dd);
  }
  dl.hidden=false;
}

function drawChart(svgId,item){
  const svg=el(svgId);
  if(!svg)return;
  const ns=svg.namespaceURI;
  svg.replaceChildren();
  if(!item.rows.length){svg.hidden=true;return;}
  const vals=item.rows.map(r=>r[1]).filter(v=>typeof v==='number'&&Number.isFinite(v));
  if(!vals.length)return;
  const lineMode=item.time_standard==='GMT';
  const dec=item.slug==='04-coastal'||item.slug==='16-ocean'||item.slug==='20-urban-growth'?3:2;
  const minV=Math.min(...vals), maxV=Math.max(...vals);
  const lo=lineMode?Math.min(0,minV)-0.04:Math.min(0,minV);
  const hi=lineMode?Math.max(0.05,maxV)+0.04:Math.max(maxV,lo+0.01);
  const span=hi-lo||1;
  const W=560,H=176,padL=54,padR=20,padT=28,padB=32,plotW=W-padL-padR,plotH=H-padT-padB;
  const add=(tag,attrs,text)=>{
    const n=document.createElementNS(ns,tag);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
    if(text!==undefined)n.textContent=text;
    svg.append(n);
    return n;
  };
  add('title',{},item.title+' ('+item.units+')');
  add('line',{x1:padL,y1:padT,x2:padL,y2:H-padB,stroke:'#567789'});
  add('line',{x1:padL,y1:H-padB,x2:W-padR,y2:H-padB,stroke:'#567789'});
  add('text',{x:padL-6,y:padT+6,fill:'#9fc0d8','font-size':10,'text-anchor':'end'},hi.toFixed(dec));
  add('text',{x:padL-6,y:H-padB,fill:'#9fc0d8','font-size':10,'text-anchor':'end'},lo.toFixed(dec));
  add('text',{x:padL+4,y:14,fill:'#cbe5f7','font-size':11},item.metric+' · '+item.units+' ('+item.time_standard+')');
  const n=item.rows.length;
  const yOf=v=>H-padB-((v-lo)/span)*plotH;
  if(lineMode){
    if(lo<0&&hi>0){
      const y0=yOf(0);
      add('line',{x1:padL,y1:y0,x2:W-padR,y2:y0,stroke:'#476478','stroke-dasharray':'4 3'});
    }
    const pts=item.rows.map((r,i)=>{
      const x=padL+(n===1?plotW/2:(i/(n-1))*plotW);
      return [x,yOf(r[1]),r];
    });
    add('polyline',{fill:'none',stroke:'#78dfdf','stroke-width':2.5,points:pts.map(p=>p[0].toFixed(1)+','+p[1].toFixed(1)).join(' ')});
    const labelStep=n>6?2:1;
    pts.forEach(([x,y,r],i)=>{
      add('circle',{cx:x,cy:y,r:4,fill:'#ffd57c',stroke:'#0b1824'});
      if(i%labelStep===0||i===n-1){
        add('text',{x,y:Math.max(24,y-8),fill:'#ecf6ff','font-size':9,'text-anchor':'middle'},r[1].toFixed(dec));
        add('text',{x,y:H-12,fill:'#9fc0d8','font-size':9,'text-anchor':'middle'},r[0].length>10?r[0].slice(11):r[0].slice(2));
      }
    });
  }else{
    const slot=plotW/n, barW=Math.min(44,slot*0.62);
    item.rows.forEach((r,i)=>{
      const val=r[1];
      const cx=padL+slot*(i+0.5);
      if(typeof val==='number'){
        const y=yOf(val), base=yOf(Math.min(Math.max(0,lo),hi));
        const top=Math.min(y,base), h=Math.max(2,Math.abs(base-y));
        add('rect',{x:cx-barW/2,y:top,width:barW,height:h,rx:3,fill:item.mode==='live'?'#ffd87a':item.db_backed?'#65ddc4':'#74b9ff',stroke:'#143547'});
        add('text',{x:cx,y:Math.max(24,top-5),fill:'#ecf6ff','font-size':10,'text-anchor':'middle'},String(val));
      }
      const lbl=r[0].length===4?r[0]:r[0].length>10?r[0].slice(5,16):r[0].slice(5);
      add('text',{x:cx,y:H-12,fill:'#9fc0d8','font-size':9,'text-anchor':'middle'},lbl);
    });
  }
  svg.hidden=false;
}

function paintContextBox(prefix,item){
  const box=el(prefix+'-ctx');
  if(!box||!item.context)return;
  const ctx=item.context;
  const parts=[ctx.label];
  if(ctx.metric)parts.push('Metric: '+ctx.metric+(ctx.units?' ('+ctx.units+')':''));
  if(ctx.granule_id)parts.push('Granule: '+ctx.granule_id+' ('+ctx.time_start+')');
  if(ctx.rows&&ctx.rows.length){
    parts.push('Values: '+ctx.rows.map(r=>r[0]+': '+r[1]).join(' | '));
  }
  const digestText=ctx.sha256&&ctx.sha256!=='0'.repeat(64)?' · sha256 '+ctx.sha256.slice(0,12)+'…':'';
  parts.push('Retrieved '+ctx.retrieved_at+digestText);
  box.replaceChildren();
  const strong=document.createElement('strong');
  strong.textContent='Secondary / Paired Provenance: ';
  const span=document.createElement('span');
  span.textContent=parts.join(' · ');
  box.append(strong,span);
  box.hidden=false;
}

const geoMounts={};

function paintArchiveCard(item){
  const prefix=SOURCE_INFO[item.slug]?.section;
  if(!prefix)return;
  if(item.slug==='02-agriculture'){
    const note=el('agri-archive');
    if(note){
      note.textContent='Verified historical baseline (fallback): '+item.metric+' '+item.rows[0][1]+' '+item.units+' at '+item.rows[0][0]+' '+item.time_standard+
        ' · '+item.provider+' '+item.product+' ('+item.sources.join(', ')+') · retrieved '+item.retrieved_at+' · sha256 '+item.sha256.slice(0,12)+'…';
    }
    return;
  }
  const statusEl=el(prefix+'-status'), metaEl=el(prefix+'-meta'), caveatEl=el(prefix+'-caveat'), badgeEl=el(prefix+'-badge');
  if(caveatEl)caveatEl.textContent=item.caveat;
  if(item.mode==='quality_hold'){
    if(badgeEl){badgeEl.className='badge badge-fallback';badgeEl.textContent='QUALITY HOLD';}
    if(statusEl)statusEl.textContent='QUALITY HOLD · provider advisory · measurements excluded';
    if(metaEl)addMeta(metaEl,[['Provider',item.provider],['Evidence','NOAA station January–July 2024 data excluded'],['Provider advisory',item.url]]);
    const chart=el(prefix+'-chart');if(chart){chart.replaceChildren();chart.hidden=true;}
    table(prefix+'-rows',['Status','Detail'],[['Withheld','NOAA quality advisory']]);
    const ctx=el(prefix+'-ctx');if(ctx){ctx.replaceChildren();ctx.hidden=true;}
    return;
  }
  const isLive=item.mode==='live', isFallback=item.mode==='archive_fallback';
  if(badgeEl){
    if(isLive){badgeEl.className='badge badge-live';badgeEl.textContent='Live online · '+item.provider;}
    else if(isFallback){badgeEl.className='badge badge-fallback';badgeEl.textContent='Archive fallback ('+(item.fallback_reason||'offline')+')';}
  }
  if(statusEl){
    const modeLabel=isLive
      ? 'LIVE online fetch'+(item.cache_hit?' (cached)':'')
      : isFallback
        ? 'ARCHIVE FALLBACK ('+(item.fallback_reason||'upstream unavailable')+')'
        : 'Provenance: '+item.provenance+(item.db_backed?' (DB-observed)':' (local verified archive)');
    statusEl.textContent=modeLabel+' · '+item.rows.length+' record(s) · observed '+(item.observed_at||item.date_range)+' · retrieved '+item.retrieved_at;
  }
  if(metaEl){
    const sourceText=item.sources.length?item.provider+(item.product?' '+item.product:'')+' ('+item.sources.join(', ')+')':item.provider;
    const pairs=[
      ['Provider & product',sourceText],
      ['Mode & cache',isLive?(item.cache_hit?'Live (warm cache)':'Live (fresh upstream)'):isFallback?'Verified archive fallback':'Verified archive baseline'],
      ['Provider cadence',item.provider_cadence||'Historical dated archive'],
      ['Evidence role',item.evidence_role],
      ['Metric & units',item.metric+' ('+item.units+')'],
      ['Region / station',item.region],
      ['Observation window',item.date_range+' '+item.time_standard],
      ['Observed & retrieved (UTC)',(item.observed_at||item.date_range)+' · '+item.retrieved_at],
    ];
    if(item.fresh_until)pairs.push(['Fresh until (UTC)',item.fresh_until]);
    if(item.sha256&&item.sha256!=='live-response')pairs.push(['Archive SHA-256',item.sha256.slice(0,16)+'…']);
    addMeta(metaEl,pairs);
  }
  const geoBox=el(prefix+'-geo');
  if(geoBox&&item.geo&&window.CortexGeo3D&&!geoMounts[prefix]){
    const markers=[item.geo.point?[item.geo.point[0],item.geo.point[1],item.location]:null].filter(Boolean);
    if(item.slug==='16-ocean')markers.push([-121.8914,36.6089,'Monterey 9413450 (temp context)']);
    geoMounts[prefix]=window.CortexGeo3D.mount(geoBox,{
      mode:'locator',
      bounds:item.geo.bounds,
      markers,
      label:item.geo.label+' · Flat WGS84 context',
      preferWebGL:focused
    });
  }
  drawChart(prefix+'-chart',item);
  const heads=item.detail_col==='quality'
    ? ['Timestamp ('+item.time_standard+')',item.metric+' ('+item.units+')','Quality status']
    : item.detail_col==='qa'
      ? ['Date / Period ('+item.time_standard+')',item.metric+' ('+item.units+')','QA & provenance detail']
      : ['Date ('+item.time_standard+')',item.metric+' ('+item.units+')'];
  table(prefix+'-rows',heads,item.rows);
  paintContextBox(prefix,item);
}

function fetchLiveCard(targetSlug,btn){
  const prefix=SOURCE_INFO[targetSlug]?.section;
  if(!prefix)return;
  if(btn){btn.disabled=true;btn.textContent='Fetching…';}
  run(prefix+'-status','live/'+targetSlug,item=>{
    paintArchiveCard(item);
    if(btn){btn.disabled=false;btn.textContent='Refresh live';}
  }).finally(()=>{
    if(btn&&btn.disabled){btn.disabled=false;btn.textContent='Retry live';}
  });
}

for(const btn of document.querySelectorAll('.live-btn[data-live-slug]')){
  btn.onclick=()=>fetchLiveCard(btn.dataset.liveSlug,btn);
}

let lastDbStatus=null, lastCatalog=null;
function renderCatalog(){
  const host=el('catalog-table'), st=el('catalog-status');
  if(!host||!st)return;
  if(!lastCatalog&&!lastDbStatus)return;
  const dbByPid=new Map((lastDbStatus?.rows||[]).map(r=>[r.project_id,r]));
  const rows=(lastCatalog||[]).map(entry=>{
    const db=dbByPid.get(entry.project_id);
    const dbProv=db
      ? db.provenance+' ('+db.source+(db.observed_at?' · obs '+db.observed_at.slice(0,10):'')+' · fresh '+db.freshness+')'
      : (lastDbStatus?.status===200?'HTTP 200 (HEAD verified; row list after restart)':'Unavailable / unqueried');
    const uiKind=entry.mode==='quality_hold'?'Quality hold · historic data excluded':entry.mode==='live_opt_in'?'Opt-in live + Western Ghats 3D DEM'
      :entry.mode==='observed_local_archive'?'On-demand live + local archive fallback'
      :entry.mode.startsWith('observed')?'On-demand live + DB archive fallback'
      :'Unknown live status · synthetic preview';
    return [String(entry.project_id).padStart(2,'0'),entry.slug,uiKind,dbProv,entry.note];
  });
  if(rows.length){
    const counts=lastDbStatus?.counts;
    st.textContent=counts
      ? 'DB projection: '+lastDbStatus.total+' rows ('+counts.observed+' observed, '+counts.unknown+' unknown, '+counts.fixture+' fixture) · live fetchers enabled for 01–06, 08–09, 13, 15–17, 20.'
      : '20-module catalog loaded · 11 usable archives, 1 quality hold, 8 without validated archive.';
    table('catalog-table',['ID','Module','Protected workspace mode','Supabase metadata','Notes & caveats'],rows);
  }
}

function statusCheck(){
  run('status','status',d=>{
    lastDbStatus=d;
    const summary=d.counts?' · '+d.total+' rows ('+d.counts.observed+' observed, '+d.counts.unknown+' unknown)':'';
    el('status').textContent=d.auth+' · '+d.database+' · HTTP '+d.status+summary+' · '+d.checked;
    renderCatalog();
  });
}

if(el('refresh')){el('refresh').onclick=statusCheck;statusCheck();}

if(!focused&&!el('terrain-standalone')){
  run('catalog-status','archive',d=>{
    Object.values(d.items||{}).forEach(paintArchiveCard);
    lastCatalog=d.catalog||[];
    renderCatalog();
  });
}else if(ARCHIVE_SLUGS.includes(slug)){
  const targetPrefix=SOURCE_INFO[slug].section;
  run(slug==='02-agriculture'?'agri-archive':targetPrefix+'-status','archive/'+slug,item=>{
    paintArchiveCard(item);
    if(slug!=='02-agriculture'){
      const btn=document.querySelector('.live-btn[data-live-slug="'+slug+'"]');
      fetchLiveCard(slug,btn);
    }
  });
}

let agriLocator=null;
function loadNagpurPower(){
  run('power','power',d=>{
    const modeTag=d.mode==='live'?'LIVE NASA POWER'+(d.cache_hit?' (cached)':''):'ARCHIVE FALLBACK ('+(d.fallback_reason||'offline')+')';
    const tempInfo=d.temperature_context?' · '+d.temperature_context.note:'';
    el('power').textContent=modeTag+' · observed '+d.observed_at+' · retrieved '+d.retrieved+tempInfo;
    addMeta(el('agriculture-meta'),[
      ['Mode & cache',d.mode==='live'?(d.cache_hit?'Live (warm cache)':'Live (fresh upstream)'):'Verified archive fallback'],
      ['Provider cadence',d.provider_cadence||'Daily MERRA-2'],
      ['Observed & retrieved (UTC)',d.observed_at+' · '+d.retrieved],
      ['Fresh until (UTC)',d.fresh_until||'Historical fallback'],
    ]);
    table('days',['UTC date','Temperature °C','Rain mm/day'],d.rows);
  },()=>{addRetryBtn('power',loadNagpurPower);});
}
function loadNagpurGibs(){
  run('gibs','gibs',(blob,res)=>{
    const img=el('image');
    const obsDate=res.headers.get('X-Observed-Date')||'latest';
    const cadence=res.headers.get('X-Provider-Cadence')||'Daily VIIRS orbital swath';
    const win=el('gibs-window');
    if(win)win.textContent='Observed '+obsDate+' UTC · 78.2–80° E, 20.5–22° N · '+cadence;
    const reader=new FileReader();
    reader.onload=()=>{
      img.onload=()=>{if(agriLocator)agriLocator.setTexture(img);};
      img.src=reader.result;
      img.hidden=false;
    };
    reader.readAsDataURL(blob);
    el('gibs').textContent='LIVE GIBS · observed '+obsDate+' UTC · retrieved '+res.headers.get('X-Retrieved');
  },()=>{
    const win=el('gibs-window');
    if(win)win.textContent='Satellite granule unavailable · 78.2–80° E, 20.5–22° N.';
    addRetryBtn('gibs',loadNagpurGibs);
  });
}
function addRetryBtn(statusId,retryFn){
  const p=el(statusId);
  if(!p||p.querySelector('.inline-retry'))return;
  const b=document.createElement('button');
  b.type='button';b.className='live-btn inline-retry';b.style.marginLeft='.5rem';b.textContent='Retry';
  b.onclick=()=>{b.remove();p.textContent='Retrying…';retryFn();};
  p.append(b);
}
if(!el('terrain-standalone')&&(!focused||slug==='02-agriculture')){
  if(el('agriculture-locator')&&window.CortexGeo3D){
    agriLocator=window.CortexGeo3D.mount(el('agriculture-locator'),{
      mode:'locator',
      bounds:[78.2,20.5,80.0,22.0],
      markers:[[79.0882,21.1458,'Nagpur POWER point']],
      label:'Nagpur 78.2–80° E, 20.5–22° N · Live GIBS plane',
      preferWebGL:true
    });
  }
  loadNagpurPower();
  loadNagpurGibs();
}

if(!el('terrain-standalone')&&(!focused||slug==='01-wildfire')){
  let fireLocator=null;
  if(el('wildfire-locator')&&window.CortexGeo3D){
    fireLocator=window.CortexGeo3D.mount(el('wildfire-locator'),{
      mode:'locator',
      bounds:[68.1,6.7,97.5,37.1],
      markers:[[73.6825,18.2450,'Western Ghats 6 km DEM patch']],
      label:'India FIRMS bbox (68.1–97.5 E, 6.7–37.1 N) · Flat WGS84 datum',
      preferWebGL:false
    });
  }
  run('terrain-status','terrain-grid',t=>{
    el('terrain-status').textContent=t.dem+' · '+t.region+' ('+t.span_km+' km, '+t.spacing_m+' m, '+t.elevation_range_m[0]+'–'+t.elevation_range_m[1]+' m '+t.datum+')';
    if(el('terrain-viewer')&&window.CortexGeo3D){
      window.CortexGeo3D.mount(el('terrain-viewer'),{
        mode:'elevation',
        terrain:t,
        label:'Western Ghats 18.2450° N, 73.6825° E · 6.016 km square only',
        preferWebGL:true
      });
    }
  });
  el('firms').onclick=()=>{
    const btn=el('firms');
    btn.disabled=true;
    btn.textContent='Loading detections…';
    el('fire').textContent='Loading live FIRMS detections…';
    let ok=false;
    run('fire','firms',d=>{
      ok=true;
      addMeta(el('wildfire-meta'),[
        ['Source & mode',d.source+' · '+(d.cache_hit?'Live (Edge cached)':'Live upstream')],
        ['Provider cadence',d.provider_cadence||'Near real-time 24h rolling'],
        ['Latest detection / retrieved (UTC)',(d.observed_at||d.retrieved)+' · '+d.retrieved],
        ['Fresh until (UTC)',d.fresh_until||'N/A'],
      ]);
      if(!d.rows.length){
        el('fire').textContent='No detections returned in this window. This does not establish absence of fire. Retrieved '+d.retrieved;
        return;
      }
      el('fire').textContent=d.rows.length+' detections returned · retrieved '+d.retrieved+' · first 100 rows shown';
      const svg=el('points');
      svg.replaceChildren();
      svg.removeAttribute('hidden');
      for(const [,x,y] of d.rows){
        const c=document.createElementNS(svg.namespaceURI,'circle');
        c.setAttribute('cx',(x-68.1)*600/29.4);c.setAttribute('cy',(37.1-y)*320/30.4);
        c.setAttribute('r',3);c.setAttribute('fill','#ffb851');svg.append(c);
      }
      if(fireLocator){
        fireLocator.setMarkers([[73.6825,18.2450,'Western Ghats DEM'],...d.rows.slice(0,50).map(([,x,y])=>[x,y,''])]);
      }
      table('detections',['Acquired UTC','Longitude','Latitude'],d.rows.slice(0,100));
    }).finally(()=>{
      btn.disabled=false;
      btn.textContent=ok?'Refresh detections':'Retry detections';
    });
  };
}
