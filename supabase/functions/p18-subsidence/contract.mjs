import {catalog,snapshot} from './los.mjs';

// Only accept the exact versioned LOS points, dated histories, coherence and reference subtraction.
function same(a,b){
  if(!b||typeof b!=='object')return Object.is(a,b);
  return a&&typeof a==='object'&&Array.isArray(a)===Array.isArray(b)
    &&Object.keys(a).length===Object.keys(b).length
    &&Object.keys(b).every(k=>Object.hasOwn(a,k)&&same(a[k],b[k]));
}
export async function read(res,pair){
  if(!res.ok||!res.body||res.headers.get('content-type')?.split(';')[0]!=='application/json')throw Error();
  const reader=res.body.getReader(),buf=new Uint8Array(8192);
  let n=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    if(n+value.length>buf.length){await reader.cancel();throw Error();}
    buf.set(value,n);n+=value.length;
  }
  const data=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(buf.subarray(0,n)));
  const expected=pair?snapshot(...pair):catalog();
  if(!expected||!same(data,expected))throw Error();
  return data;
}
