export type Selection={id:string;group:string;league:"NBA"|"NFL";event:string;player:string;name:string;metric:string;side:"over"|"under";line:number;quoteId:string|null;book:string;recordedAt:string;observed:number|null;observedAt:string|null};
export const selectionKey="sports-picker.research-selections.v1";
export const selectionLimit=200;
const text=(s:unknown,max:number)=>typeof s==="string"&&s.trim().length>0&&s.length<=max&&!/[\u0000-\u001f]/.test(s);
const time=(s:unknown)=>typeof s==="string"&&Number.isFinite(Date.parse(s));
export function validSelection(value:unknown):value is Selection{
 if(!value||typeof value!=="object")return false;
 const s=value as Partial<Selection>;
 return typeof s.id==="string"&&/^[a-f0-9-]{36}$/.test(s.id)&&text(s.group,80)&&(s.league==="NBA"||s.league==="NFL")&&
 typeof s.event==="string"&&/^\d{1,24}$/.test(s.event)&&typeof s.player==="string"&&new RegExp("^"+(s.league==="NBA"?"nba":"espn")+":\\d{1,24}$").test(s.player)&&
 text(s.name,120)&&typeof s.metric==="string"&&/^[a-z][a-z0-9_]{0,39}$/.test(s.metric)&&(s.side==="over"||s.side==="under")&&
 typeof s.line==="number"&&Number.isFinite(s.line)&&Math.abs(s.line)<=100000&&s.line*2%1===0&&
 (s.quoteId===null||(typeof s.quoteId==="string"&&/^[a-f0-9]{64}$/.test(s.quoteId)))&&text(s.book,80)&&time(s.recordedAt)&&
 ((s.observed===null&&s.observedAt===null)||(typeof s.observed==="number"&&Number.isFinite(s.observed)&&Math.abs(s.observed)<=100000&&time(s.observedAt)));
}
export function decodeSelections(raw:string|null):Selection[]{
 try{if(raw&&raw.length>512000)return [];const d=JSON.parse(raw??"[]");if(!Array.isArray(d))return [];return [...new Map(d.filter(validSelection).map(s=>[s.id,s])).values()].slice(0,selectionLimit)}catch{return []}
}
export function selectionResult(s:Selection):"pending"|"above"|"equal"|"below"{
 return s.observed===null?"pending":s.observed>s.line?"above":s.observed===s.line?"equal":"below";
}
export function summarizeSelections(items:Selection[]){
 const result={pending:0,matching:0,opposite:0,equal:0};
 for(const s of items){const r=selectionResult(s);if(r==="pending"||r==="equal")result[r]++;else if((r==="above")===(s.side==="over"))result.matching++;else result.opposite++}
 return result;
}
