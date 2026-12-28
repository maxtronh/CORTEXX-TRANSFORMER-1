// Shared wire contract and local-coordinate math. No scene geometry or data fallback.
export const version='p04.v1';
export const source='Hand-authored coastal fixture';
export const grid='Local engineering grid (m), x alongshore, +y seaward';
export const dates={'demo-a':'2024-01-18','demo-b':'2024-04-12','demo-c':'2024-08-25'};
export const transects=[{id:'T1',along:100},{id:'T2',along:250},{id:'T3',along:400}];
export const uncertaintyBasis='Independent fixture errors assumed; not a validated positional error model';
export const maxBytes=32768;
export const envelope={version,source,dataMode:'synthetic',synthetic:true,grid};

export function route(request){
  const url=new URL(request.url);
  const path=url.pathname.replace(/^\/(?:api\/|functions\/v1\/)?p04-coastal(?=\/|$)/,'');
  if(request.method!=='GET')return {status:405,error:'method_not_allowed'};
  if(!['/scenes','/comparison'].includes(path))return {status:404,error:'unknown_route'};
  const params=url.searchParams;
  const keys=path==='/comparison'?['from','to']:[];
  if(url.search.length>100||[...params.keys()].some(k=>![...keys,'mode'].includes(k)||params.getAll(k).length!==1)
      ||keys.some(k=>!params.get(k)))return {status:400,error:'invalid_query'};
  const mode=params.get('mode')??'synthetic';
  if(mode==='historical')return {status:404,error:'historical_unavailable'};
  if(mode!=='synthetic')return {status:400,error:'invalid_mode'};
  const from=params.get('from'),to=params.get('to');
  if(keys.length){
    if(!Object.hasOwn(dates,from)||!Object.hasOwn(dates,to))return {status:404,error:'unknown_scene'};
    if(from===to)return {status:422,error:'identical_scenes'};
  }
  return {path,from,to,search:url.search};
}

export function validLine(line){
  if(!Array.isArray(line)||line.length<2||line.length>128)return false;
  let last=-1;
  for(const p of line){
    if(!Array.isArray(p)||p.length!==2||!Number.isFinite(p[0])||!Number.isFinite(p[1])
       ||p[0]<0||p[0]>500||p[1]<0||p[1]>90||p[0]<=last)return false;
    last=p[0];
  }
  return true;
}
function crossing(line,x){
  if(!validLine(line))return null;
  for(let i=1;i<line.length;i++){
    const [left,a]=line[i-1],[right,b]=line[i];
    if(left<=x&&x<=right)return a+(b-a)*((x-left)/(right-left));
  }
  return null;
}
const validTide=n=>Number.isFinite(n)&&Math.abs(n)<=90;
const validSigma=n=>Number.isFinite(n)&&n>=0&&n<=500;
export function compare(a,b){
  if(!a||!b||a.id===b.id)return null;
  const pair=[a,b];
  const sameDatum=pair.every(s=>s.datum==='DEMO-0');
  const tides=pair.every(s=>validTide(s.tideM));
  const difference=sameDatum&&tides?Math.abs(a.tideM-b.tideM):null;
  // Compare before display rounding. Allow only subtraction roundoff at the boundary.
  const epsilon=Number.EPSILON*Math.max(1,Math.abs(a.tideM??0),Math.abs(b.tideM??0));
  const reason=!sameDatum?'Missing or incompatible datum':
    !tides?'Missing or invalid tide':
    !pair.every(s=>validSigma(s.sigmaM))?'Missing or invalid uncertainty':
    difference>0.15+epsilon?'Tide difference exceeds the synthetic cutoff':null;
  const rows=transects.map(({id,along})=>{
    const baseline=crossing(a.line,along),selected=crossing(b.line,along);
    const problems=[];
    for(const [s,name,value] of [[a,'baseline',baseline],[b,'comparison',selected]]){
      if(s.line==null)problems.push('Missing '+name+' line');
      else if(!validLine(s.line))problems.push('Invalid '+name+' line');
      else if(value===null)problems.push('No '+name+' crossing');
    }
    if(reason)problems.push(reason);
    return {id,along,baseline,selected,reason:problems.join(' / ')||null,
      deltaM:problems.length?null:selected-baseline,
      combinedSigmaM:problems.length?null:Math.hypot(a.sigmaM,b.sigmaM)};
  });
  return {first:a.id,second:b.id,tideDifferenceM:difference===null?null:Number(difference.toPrecision(14)),
    tideLimitM:0.15,comparable:rows.some(r=>!r.reason),reason,uncertaintyBasis,rows};
}

function check(ok){if(!ok)throw Error('Invalid coastal payload');}
function match(actual,expected){
  if(expected===null||typeof expected!=='object')return check(actual===expected);
  check(actual&&typeof actual==='object'&&Array.isArray(expected)===Array.isArray(actual)
    &&Object.keys(actual).length===Object.keys(expected).length);
  for(const [k,v] of Object.entries(expected))match(actual[k],v);
}
export function validate(data,from,to){
  check(new TextEncoder().encode(JSON.stringify(data)).length<=maxBytes);
  for(const [k,v] of Object.entries(envelope))check(data?.[k]===v);
  const ids=from===undefined?Object.keys(dates):[from,to];
  check(Array.isArray(data.scenes)&&data.scenes.length===ids.length);
  data.scenes.forEach((s,i)=>{
    check(typeof s.id==='string'&&s.id===ids[i]&&Object.hasOwn(dates,s.id)&&s.date===dates[s.id]&&s.source===source);
    check(validLine(s.line)&&[null,'DEMO-0'].includes(s.datum));
    check((s.sigmaM===null||validSigma(s.sigmaM))&&(s.tideM===null||validTide(s.tideM)));
  });
  if(from!==undefined){
    check(from!==to);
    match(data.result,compare(...data.scenes));
  }else match(data.transects,transects);
  return data;
}
export async function readBody(response){
  const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let size=0,body='';
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>maxBytes){await reader.cancel();throw Error('Oversized response');}
      body+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(body+decoder.decode());
  }finally{reader.releaseLock();}
}
