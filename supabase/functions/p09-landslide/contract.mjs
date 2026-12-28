import {catalog,screen} from './screen.mjs';

// Only the three pinned fixtures are supported. Recompute every tile from the source grid.
function equal(a,b){
  if(typeof b==='number'&&!Number.isInteger(b))return Number.isFinite(a)&&Math.abs(a-b)<1e-10;
  if(!b||typeof b!=='object')return a===b;
  return a&&typeof a==='object'&&Array.isArray(a)===Array.isArray(b)
    &&Object.keys(a).length===Object.keys(b).length
    &&Object.keys(b).every(k=>Object.hasOwn(a,k)&&equal(a[k],b[k]));
}
export async function read(res,id){
  if(!res.ok||!res.body||res.headers.get('content-type')?.split(';')[0]!=='application/json')throw Error();
  const reader=res.body.getReader(),buf=new Uint8Array(16384);
  let n=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    if(n+value.length>buf.length){await reader.cancel();throw Error();}
    buf.set(value,n);n+=value.length;
  }
  const data=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(buf.subarray(0,n)));
  const expected=id===null?catalog():screen(id);
  if(!expected||!equal(data,expected))throw Error();
  return data;
}
