import "server-only";
import {readFile,lstat} from "node:fs/promises";
import {dirname,join} from "node:path";

export type Bin={bin:number;n:number;mean_prediction:number;observed_fraction:number};
export type Score={n:number;brier:number|null;log_loss:number|null;ece:number|null;bins:Bin[]};
export type Scores=Record<string,Score>;
export type Historical={league:string;metric:string;train_n:number;calibration_n:number;holdout_n:number;holdout_games:number;scores:Scores};
export type Task={league:string;metric:string;enrolled:number;scored:number;distinct_games:number;scored_games:number;states:Record<string,number>;scores:Scores;interval:{low:number;high:number;events:number}|null};
export type Diagnostics={version:1;generated_at:string;training_at:string;audit_at:string;trial_start:string;trial_end:string;candidate:string;prediction_display_allowed:false;validation_eligible:false;enrolled:number;scored:number;distinct_games:number;days:{date:string;count:number}[];tasks:Task[];historical:Historical[];blockers:string[];scope:string};
const allowedMetrics:Record<string,string[]>={NBA:["pts","reb","ast","fg3m","stl","blk"],NFL:["passing_yards","rushing_yards","receiving_yards","receptions"]};
const modelNames=["baseline","logistic","logistic_platt","boosted","boosted_platt"];
const count=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<=1e8;
const ratio=(v:unknown,max=1):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=max;
const timestamp=(s:unknown):s is string=>typeof s==="string"&&s.length<=64&&Number.isFinite(Date.parse(s));
const date=(s:unknown):s is string=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
function validScores(v:unknown,n:number):boolean{
 if(!object(v)||!v.baseline||!v.logistic_platt)return false;
 return Object.entries(v).every(([key,value])=>{
  if(!modelNames.includes(key)||!object(value)||value.n!==n||!Array.isArray(value.bins)||value.bins.length>10)return false;
  const keys=["brier","log_loss","ece"];
  if(!keys.every(k=>n===0?value[k]===null:ratio(value[k],k==="log_loss"?30:1)))return false;
  const ids=new Set<number>();let total=0;
  for(const b of value.bins){
    if(!object(b)||!count(b.bin)||b.bin>9||ids.has(b.bin)||!count(b.n)||!ratio(b.mean_prediction)||!ratio(b.observed_fraction))return false;
    ids.add(b.bin);total+=b.n;
  }
  return total===n;
 });
}
function validTask(v:unknown):v is Record<string,unknown>{
 return object(v)&&typeof v.league==="string"&&typeof v.metric==="string"&&!!allowedMetrics[v.league]?.includes(v.metric);
}
export function parseDiagnostics(value:unknown):Diagnostics{
 if(!object(value)||value.version!==1||value.prediction_display_allowed!==false||value.validation_eligible!==false||value.candidate!=="logistic_platt")throw Error("invalid diagnostics");
 const d=value as unknown as Diagnostics;
 if(![d.generated_at,d.training_at,d.audit_at].every(timestamp)||!date(d.trial_start)||!date(d.trial_end)||d.trial_start>d.trial_end||![d.enrolled,d.scored,d.distinct_games].every(count)||d.scored>d.enrolled||!Array.isArray(d.days)||d.days.length>366||!Array.isArray(d.tasks)||d.tasks.length>10||!Array.isArray(d.historical)||d.historical.length!==10)throw Error("invalid diagnostics counts");
 const historical=new Set<string>();const tasks=new Set<string>();let enrolled=0,scored=0,days=0;
 for(const h of d.historical){
  if(!validTask(h)||![h.train_n,h.calibration_n,h.holdout_n,h.holdout_games].every(count)||!validScores(h.scores,h.holdout_n))throw Error("invalid historical task");
  const id=h.league+":"+h.metric;if(historical.has(id))throw Error("duplicate task");historical.add(id);
 }
 for(const t of d.tasks){
  if(!validTask(t)||![t.enrolled,t.scored,t.distinct_games,t.scored_games].every(count)||t.scored>t.enrolled||t.scored_games>t.distinct_games||!object(t.states)||!Object.values(t.states).every(count)||Object.values(t.states).reduce((a,b)=>a+b,0)!==t.enrolled||(t.states.shadow_scored??0)!==t.scored||!validScores(t.scores,t.scored))throw Error("invalid trial task");
  const id=t.league+":"+t.metric;if(tasks.has(id))throw Error("duplicate task");tasks.add(id);
  enrolled+=t.enrolled;scored+=t.scored;
  if(t.interval!==null&&(!object(t.interval)||typeof t.interval.low!=="number"||typeof t.interval.high!=="number"||!Number.isFinite(t.interval.low)||!Number.isFinite(t.interval.high)||t.interval.low< -1||t.interval.high>1||t.interval.low>t.interval.high||!count(t.interval.events)))throw Error("invalid interval");
 }
 const seen=new Set<string>();
 for(const day of d.days){if(!object(day)||!date(day.date)||seen.has(day.date)||!count(day.count))throw Error("invalid day");seen.add(day.date);days+=day.count;}
 if(enrolled!==d.enrolled||scored!==d.scored||days!==d.enrolled)throw Error("aggregate mismatch");
 if(!Array.isArray(d.blockers)||d.blockers.length>10||!d.blockers.every(b=>typeof b==="string"&&b.length<300)||typeof d.scope!=="string"||d.scope.length>300)throw Error("invalid scope");
 return d;
}
export async function loadDiagnostics():Promise<Diagnostics>{
 if(process.env.SPORTS_RESEARCH_PRIVATE_PREVIEW!=="1"||!process.env.SPORTS_RESEARCH_PROJECTION)throw Error("private diagnostics unavailable");
 const path=join(dirname(process.env.SPORTS_RESEARCH_PROJECTION),"cp6-model-diagnostics.json");
 const info=await lstat(path);
 if(!info.isFile()||info.isSymbolicLink()||info.size<=0||info.size>1024*1024)throw Error("invalid diagnostics file");
 const raw=await readFile(path,"utf8");
 if(Buffer.byteLength(raw)>1024*1024)throw Error("invalid diagnostics size");
 return parseDiagnostics(JSON.parse(raw));
}
