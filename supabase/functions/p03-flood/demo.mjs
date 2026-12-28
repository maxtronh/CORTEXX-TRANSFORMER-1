// Synthetic geography for UI development only; no historical event is represented.
export const event = {
 id:'nagpur-demo', label:'Nagpur regional synthetic example', synthetic:true,
 bounds:[78.94,21.01,79.24,21.24],
 acquisitions:[
  {id:'demo-01',acquiredAt:'2024-07-15T06:00:00Z',ring:[[79.04,21.08],[79.07,21.076],[79.093,21.10],[79.088,21.123],[79.06,21.12],[79.04,21.08]]},
  {id:'demo-02',acquiredAt:'2024-07-18T06:00:00Z',ring:[[79.018,21.076],[79.06,21.066],[79.108,21.085],[79.111,21.13],[79.07,21.144],[79.036,21.117],[79.018,21.076]]},
  {id:'demo-03',acquiredAt:'2024-07-21T06:00:00Z',ring:[[79.057,21.09],[79.086,21.085],[79.101,21.107],[79.084,21.122],[79.065,21.113],[79.057,21.09]]}
 ]
};
export function extent(scene) {
 return {
  type:'FeatureCollection',
  features:[{type:'Feature',id:scene.id,geometry:{type:'Polygon',coordinates:[scene.ring]},
   properties:{synthetic:true,acquiredAt:scene.acquiredAt}}],
  metadata:{synthetic:true,eventId:event.id,acquisitionId:scene.id,acquiredAt:scene.acquiredAt,
   bounds:event.bounds,source:'Hand-authored demonstration fixture'}
 };
}
