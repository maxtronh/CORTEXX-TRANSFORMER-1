// Synthetic non-overlapping observation footprints. Not GEDI data.
export const meta=Object.freeze({schema:"p19-forest-carbon/footprints-v1",synthetic:true,
 densityUnit:"Mg dry aboveground biomass/ha",heightUnit:"m",minFootprints:2});
const sites=[
 {id:"W1",stratum:"west",x:-1.65,y:-.6,areaHa:.06,heightM:18,density:102,sigma:19,qa:"usable"},
 {id:"W2",stratum:"west",x:-.9,y:.4,areaHa:.09,heightM:22,density:146,sigma:24,qa:"usable"},
 {id:"W3",stratum:"west",x:-.6,y:-1.1,areaHa:.07,heightM:20,density:null,sigma:null,qa:"biomass unavailable"},
 {id:"W4",stratum:"west",x:-1.7,y:1.0,areaHa:.10,heightM:17,density:86,sigma:16,qa:"usable"},
 {id:"E1",stratum:"east",x:.9,y:-.8,areaHa:.06,heightM:25,density:170,sigma:29,qa:"usable"},
 {id:"E2",stratum:"east",x:1.5,y:.3,areaHa:.08,heightM:null,density:null,sigma:null,qa:"masked"},
 {id:"E3",stratum:"east",x:.45,y:.75,areaHa:.10,heightM:23,density:null,sigma:null,qa:"biomass unavailable"},
];
export function catalog(){return {...meta,strata:["all","west","east"]};}
export function summary(stratum){
 if(!catalog().strata.includes(stratum))return null;
 return aggregate(stratum,sites.filter(p=>stratum==="all"||p.stratum===stratum));
}

// Bounds apply only to this schematic. Positions are fixed and disjoint.
export function aggregate(stratum,input){
 const expected=sites.filter(p=>stratum==="all"||p.stratum===stratum);
 if(!expected.length||!Array.isArray(input)||input.length!==expected.length)throw RangeError();
 const footprints=Array.from(input,(p,i)=>{
   const ref=expected[i];
   if(!['id','stratum','x','y'].every(k=>p[k]===ref[k]))throw RangeError();
   const valid=(v,max)=>Number.isFinite(v)&&v>=0&&v<=max;
   if(!valid(p.areaHa,1)||p.areaHa<.001||p.areaHa!==ref.areaHa)throw RangeError();
   const canopy=valid(p.heightM,150),density=valid(p.density,2000),sigma=valid(p.sigma,2000);
   if(p.qa==='usable'){
     if(!canopy||!density||!sigma)throw RangeError();
   }else if(p.density!==null||p.sigma!==null||
     !(p.qa==='masked'&&p.heightM===null||p.qa==='biomass unavailable'&&canopy))throw RangeError();
   return {...p};
 });
 const valid=footprints.filter(p=>p.qa==="usable");
 const areaHa=valid.reduce((sum,p)=>sum+p.areaHa,0);
 const sufficient=valid.length>=meta.minFootprints;
 return {...meta,stratum,footprints,candidateCount:footprints.length,usableBiomassCount:valid.length,
   sampledBiomassAreaHa:areaHa,
   sampledMeanDensity:sufficient?valid.reduce((sum,p)=>sum+p.areaHa*p.density,0)/areaHa:null,
   illustrativeMeanSigma:sufficient?Math.hypot(...valid.map(p=>p.areaHa*p.sigma))/areaHa:null};
}
