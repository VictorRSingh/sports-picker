// Presentation-only aggregation of the already validated V2 archive.
export type Decision={profile:string;day:string;state:string;result:string;stake:number;net:number|null;legs:{result:string}[]};
export function summarize(rows:Decision[]){
 const resolved=rows.filter(t=>t.state==="virtual-ticket"&&(t.result==="win"||t.result==="loss"));
 const wins=resolved.filter(t=>t.result==="win").length,losses=resolved.length-wins;
 const pending=rows.filter(t=>t.state==="virtual-ticket"&&t.result==="unresolved").length,abstained=rows.filter(t=>t.state==="no-bet").length;
 const legs=rows.filter(t=>t.state==="virtual-ticket").flatMap(t=>t.legs);
 const correctLegs=legs.filter(l=>l.result==="win").length,incorrectLegs=legs.filter(l=>l.result==="loss").length,pendingLegs=legs.filter(l=>l.result==="unresolved").length;
 const financial=resolved.every(t=>Number.isFinite(t.stake)&&t.stake>=0&&typeof t.net==="number"&&Number.isFinite(t.net));
 const stake=financial?resolved.reduce((sum,t)=>sum+t.stake,0):null,net=financial?resolved.reduce((sum,t)=>sum+(t.net??0),0):null;
 return {decisions:rows.length,wins,losses,pending,abstained,correctLegs,incorrectLegs,pendingLegs,stake,net,roi:stake!==null&&stake>0&&net!==null?net/stake:null,ticketAccuracy:resolved.length?wins/resolved.length:null,legAccuracy:correctLegs+incorrectLegs?correctLegs/(correctLegs+incorrectLegs):null};
}
export function byDay(rows:Decision[]){
 return [...new Set(rows.map(t=>t.day))].sort().map(day=>({day,...summarize(rows.filter(t=>t.day===day))}));
}
