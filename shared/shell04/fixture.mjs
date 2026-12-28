const [slug, endpoint, query] = process.argv.slice(2);
const url = 'http://localhost/'+endpoint+(query?'?'+query:'');
const request = new Request(url);
async function fixture(){
  const api=new Request('http://localhost/api/p'+slug+(slug==='05-urban-heat'?'/map':'')+(query?'?'+query:''));
  switch(slug){
    case '05-urban-heat': {
      const {fixtureClient,loadBundle}=await import('../../projects/05-urban-heat/dev.mjs');
      const {heatRoute}=await import('../../projects/05-urban-heat/proxy.mjs');
      return heatRoute(api,()=>fixtureClient(),await loadBundle(new URL('./heat.json',import.meta.url)));
    }
    case '06-air-quality': {
      const {mockClient}=await import('../../projects/06-air-quality/dev.mjs');
      const {airRoute}=await import('../../projects/06-air-quality/proxy.mjs');
      return airRoute(api,()=>mockClient());
    }
    case '07-neo':
    case '08-water':
    case '09-landslide':
    case '10-space-telemetry':
    case '11-methane':
    case '12-marine':
    case '13-glacier':
    case '14-reef':
    case '15-dust':
    case '16-ocean':
    case '17-solar':
    case '18-subsidence':
    case '19-forest-carbon':
    case '20-urban-growth': {
      const {handler}=await import('../../supabase/functions/p'+slug+'/handler.mjs');
      const user={id:'preview',is_anonymous:false};
      const edge=handler(()=>({user}));
      const invokeRaw=(path,signal)=>edge(new Request('http://localhost/'+path,{signal}));
      return handler(()=>({user,invokeRaw}),true)(api);
    }
    case '01-wildfire':
      if(query || endpoint!=='india')return Response.json({}, {status:400});
      return Response.json({type:'FeatureCollection',features:['high','low'].map((confidence_level,i)=>({
        type:'Feature',geometry:{type:'Point',coordinates:[79+i,21]},
        properties:{confidence_level,acquired_at_utc:'2025-01-01T10:00:00Z',frp_mw:6}
      })),metadata:{synthetic:true,region:'IN',source:'VIIRS_NOAA20_NRT',retrieved_at_utc:'2025-01-01T12:00:00Z'}});
    case '02-agriculture': return (await import('../../projects/02-agriculture/fixture.mjs')).preview(request);
    case '03-flood': return (await import('../../supabase/functions/p03-flood/handler.mjs')).handleFlood(request);
    case '04-coastal': return (await import('../../supabase/functions/p04-coastal/handler.mjs')).handleCoastal(request);
    default: throw Error();
  }
}
const response=await fixture();
console.log(JSON.stringify([response.status,await response.json()]));
