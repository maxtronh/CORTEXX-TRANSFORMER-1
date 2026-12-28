import {catalog,compareScenes} from './extent.mjs';
export function parse(req){
  if(req.method!=='GET')return 405;
  const u=new URL(req.url),q=u.searchParams;
  if(!['/api/p08-water','/p08-water','/functions/v1/p08-water'].includes(u.pathname))return 404;
  if(!u.search)return null;
  if(u.search.length>80||[...q].length!==2||!q.has('earlier')||!q.has('later'))return 400;
  const pair=[q.get('earlier'),q.get('later')];
  if(!pair.every(d=>catalog().dates.includes(d)))return 404;
  return pair[0]<pair[1]?pair:400;
}
export const sample=pair=>pair?compareScenes(...pair):catalog();

// Validate against the exact ordered synthetic grid and recomputed diagnostics.
function same(a,b){
  if(!b||typeof b!=='object')return a===b;
  return a&&typeof a==='object'&&Array.isArray(a)===Array.isArray(b)
    &&Object.keys(a).length===Object.keys(b).length
    &&Object.keys(b).every(k=>Object.hasOwn(a,k)&&same(a[k],b[k]));
}
export async function read(res,pair){
  if(!res.ok||!res.body||res.headers.get('content-type')?.split(';')[0]!=='application/json')
    throw Error('Unavailable');
  const reader=res.body.getReader(),buf=new Uint8Array(16384);
  let n=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    if(n+value.length>buf.length){await reader.cancel();throw Error('Oversize');}
    buf.set(value,n);
    n+=value.length;
  }
  const data=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(buf.subarray(0,n)));
  const expected=sample(pair);
  if(!expected||!same(data,expected))throw Error('Invalid grid');
  return data;
}
