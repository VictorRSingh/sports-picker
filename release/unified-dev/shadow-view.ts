// Pure display helpers. Never modify the archived estimates or identity joins.
export type DisplayRow={eventId:string;playerId:string;team:string;metric:string;startsAt:string;homeTeam?:string;awayTeam?:string;lineup:{role:string;recency:string;evidenceClass:string};injuries:{ownStatus:string;teammates:{playerId:string;status:string}[]}};
type Player={provider_player_id:string;provider_name:string|null;team:string};
type Event={league:string;event_id:string;game_date:string;players:Player[]};
export type Query=Record<string,string|string[]|undefined>;
const id=/^nba:[1-9]\d*$/;
const cleanName=(x:unknown)=>typeof x==="string"&&x.trim().length>0&&x.length<=150&&!/[\u0000-\u001f\u007f]/.test(x)?x.trim():null;
export function namesFrom(events:Event[]){
 const names=new Map<string,Set<string>>();
 for(const e of events){if(e.league!=="NBA")continue;for(const p of e.players){const name=cleanName(p.provider_name);if(!id.test(p.provider_player_id)||!name)continue;
 const values=names.get(p.provider_player_id)??new Set<string>();values.add(name);names.set(p.provider_player_id,values);
 }}
 return new Map([...names].filter(([,v])=>v.size===1).map(([k,v])=>[k,[...v][0]]));
}
export const displayName=(id:string,names:Map<string,string>)=>names.get(id)??id;
export const gameLabel=(r:DisplayRow)=>cleanName(r.awayTeam)&&cleanName(r.homeTeam)?r.awayTeam+" @ "+r.homeTeam:"Event "+r.eventId;
const one=(q:Query,k:string)=>typeof q[k]==="string"?q[k] as string:"";
export function filterRows<T extends DisplayRow>(rows:T[],q:Query,names:Map<string,string>){
 const options={
  metric:[...new Set(rows.map(r=>r.metric))].sort(),
  team:[...new Set(rows.map(r=>r.team))].sort(),
  game:[...new Set(rows.map(r=>r.eventId))].sort(),
  role:[...new Set(rows.map(r=>r.lineup.role))].sort(),
  evidence:["confirmed","provisional"],
  injury:["out","no-reported-out"]
 };
 const choose=(k:keyof typeof options)=>options[k].includes(one(q,k))?one(q,k):"";
 const filters={metric:choose("metric"),team:choose("team"),game:choose("game"),role:choose("role"),evidence:choose("evidence"),injury:choose("injury"),player:one(q,"player").trim().slice(0,120)};
 const search=filters.player.toLocaleLowerCase("en-CA");
 const filtered=rows.filter(r=>(!filters.metric||r.metric===filters.metric)&&(!filters.team||r.team===filters.team)&&(!filters.game||r.eventId===filters.game)&&(!filters.role||r.lineup.role===filters.role)&&(!filters.evidence||(filters.evidence==="confirmed")===(r.lineup.evidenceClass==="provider-reported-confirmed"))&&(!filters.injury||(filters.injury==="out")===r.injuries.teammates.some(t=>t.status==="out"))&&(!search||displayName(r.playerId,names).toLocaleLowerCase("en-CA").includes(search)||r.playerId.includes(search)));
 const count=Math.max(1,Math.ceil(filtered.length/40)),raw=one(q,"page"),page=Math.min(count,Math.max(1,/^\d{1,5}$/.test(raw)?Number(raw):1));
 return {options,filters,filtered,visible:filtered.slice((page-1)*40,page*40),page,count};
}
export function pageLink(day:string,filters:Record<string,string>,page:number){
 return "?"+new URLSearchParams({day,...Object.fromEntries(Object.entries(filters).filter(([,v])=>!!v)),page:String(page)}).toString();
}
export type Score={n:number;active:number;baselineMAE:number;variantMAE:number;baselineRMSE:number;variantRMSE:number};
export function compare(baseline:number,variant:number){
 if(!Number.isFinite(baseline)||!Number.isFinite(variant)||baseline<0||variant<0)throw Error("Invalid paired errors");
 const scale=Math.max(baseline,variant);
 return {baselineWidth:scale?100*baseline/scale:0,variantWidth:scale?100*variant/scale:0,improvement:baseline>0?100*(baseline-variant)/baseline:null};
}
