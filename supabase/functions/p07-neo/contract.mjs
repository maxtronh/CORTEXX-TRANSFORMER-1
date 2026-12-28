import {catalog,metadata,describeOrbit} from './geometry.mjs';

export function query(req){
  if(req.method!=='GET')return {status:405};
  const u=new URL(req.url), q=u.searchParams;
  if(!['/p07-neo','/functions/v1/p07-neo','/api/p07-neo'].includes(u.pathname))return {status:404};
  if(u.search.length>80 || [...q.keys()].some(k=>!['mode','orbit'].includes(k)||q.getAll(k).length!==1)
    || (q.has('mode')&&q.get('mode')!=='sample'))return {status:400};
  const id=q.get('orbit');
  if(id!==null&&!catalog().some(o=>o.id===id))return {status:404};
  return {id,search:u.search};
}
export const sample=id=>id===null?{...metadata,available:catalog()}:describeOrbit(id);

function matches(a,b){
  if(typeof b==='number')return Number.isFinite(a)&&Math.abs(a-b)<1e-12;
  if(!b||typeof b!=='object')return a===b;
  return a && typeof a==='object' && Array.isArray(a)===Array.isArray(b)
    && Object.keys(a).length===Object.keys(b).length
    && Object.keys(b).every(k=>Object.hasOwn(a,k)&&matches(a[k],b[k]));
}
export async function read(response,id){
  if(!response.ok||!response.body||response.headers.get('content-type')?.split(';')[0]!=='application/json')
    throw Error('Unavailable');
  const reader=response.body.getReader(), bytes=new Uint8Array(24576);
  let offset=0;
  for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    if(offset+value.length>bytes.length){await reader.cancel();throw Error('Too large');}
    bytes.set(value,offset);
    offset+=value.length;
  }
  const data=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(bytes.subarray(0,offset)));
  const expected=sample(id);
  if(!expected||!matches(data,expected))throw Error('Invalid sample');
  return data;
}
