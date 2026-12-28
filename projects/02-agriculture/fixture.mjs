import {buildHandler} from '../../supabase/functions/p02-agriculture/handler.mjs';

export const sample={
  header:{time_standard:'UTC',fill_value:-999},
  parameters:{T2M:{units:'C'},PRECTOTCORR:{units:'mm/day'}},
  properties:{parameter:{T2M:{20240801:26.51,20240802:-999,20240803:27},
                         PRECTOTCORR:{20240801:0,20240803:2.5}}}
};
export const preview=buildHandler({
  synthetic:true, authorize:()=>({id:'offline',is_anonymous:false}),
  fetchPower:async()=>Response.json(sample)
});
