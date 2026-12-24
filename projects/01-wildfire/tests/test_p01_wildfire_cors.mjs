import assert from "node:assert/strict";
import {test} from "node:test";
let handle;
globalThis.Deno={
  serve(handler){handle=handler;},
  env:{get(name){
    assert.equal(name,"WILDFIRE_ALLOWED_ORIGINS","CORS and unauthenticated requests must not read credentials");
    return "https://cortex.example, https://review.example";
  }},
};
globalThis.fetch=()=>{throw Error("Network must never be invoked by preflight or rejected calls.");};
await import("../../../supabase/functions/p01-wildfire/index.ts");
const req=(method,origin,requestedMethod)=>handle(new Request("https://example.invalid/?region=IN",{
  method,headers:{...(origin?{Origin:origin}:{}),...(requestedMethod?{"Access-Control-Request-Method":requestedMethod}:{})},
}));
test("allowed browser preflight permits GET and expected headers",async()=>{
  const r=await req("OPTIONS","https://cortex.example","GET");
  assert.equal(r.status,204);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"),"https://cortex.example");
  assert.match(r.headers.get("Vary"),/Origin/);
  assert.match(r.headers.get("Access-Control-Allow-Headers"),/authorization/);
});
test("unlisted and null origins get no CORS grant",async()=>{
  for(const origin of ["https://wrong.example","null"]){
    const r=await req("OPTIONS",origin,"GET");
    assert.equal(r.status,403);
    assert.equal(r.headers.get("Access-Control-Allow-Origin"),null);
  }
});
test("allowed browser GET is still gated by authentication",async()=>{
  const r=await req("GET","https://review.example");
  assert.equal(r.status,401);
  assert.equal(r.headers.get("Access-Control-Allow-Origin"),"https://review.example");
  assert.equal((await r.json()).error,"sign_in_required");
});
test("invalid preflights and hostile origin GETs are rejected",async()=>{
  assert.equal((await req("OPTIONS","https://review.example","POST")).status,400);
  assert.equal((await req("GET","https://cortex.example.attacker.invalid")).status,403);
  assert.equal((await req("GET")).status,401);
});

test("preflight limits requested headers",async()=>{
  for(const [requested,expected] of [['Authorization, apikey, X-Client-Info',204],['x-foreign',400]]){
    const response=await handle(new Request('https://example.invalid/',{
      method:'OPTIONS',headers:{Origin:'https://review.example',
        'Access-Control-Request-Method':'GET','Access-Control-Request-Headers':requested}
    }));
    assert.equal(response.status,expected);
  }
});
