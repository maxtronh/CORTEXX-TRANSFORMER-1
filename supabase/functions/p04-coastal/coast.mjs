// Synthetic coordinates are metres in an invented local frame, not WGS84.
import {source} from './contract.mjs';
export {compare,transects,uncertaintyBasis} from './contract.mjs';
export const scenes=[
 {source,id:'demo-a',date:'2024-01-18',datum:'DEMO-0',tideM:0.30,sigmaM:3,line:[[0,32],[100,34],[250,44],[400,39],[500,35]]},
 {source,id:'demo-b',date:'2024-04-12',datum:'DEMO-0',tideM:0.32,sigmaM:4,line:[[0,34],[100,38],[250,41],[400,41],[500,38]]},
 {source,id:'demo-c',date:'2024-08-25',datum:'DEMO-0',tideM:0.78,sigmaM:4,line:[[0,41],[100,46],[250,49],[400,51],[500,48]]}
];
