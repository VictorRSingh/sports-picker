type Row={date:string;team:string;value:number|null};
export function historyRows(history:unknown,metric:string,window:5|10|15):Row[]{
 if(!Array.isArray(history))return [];
 return history.slice(-15).slice(-window).map(r=>{
  const value=r?.metrics?.[metric];
  return {date:typeof r?.date==="string"?r.date:"Unknown",team:typeof r?.team==="string"?r.team:"Unknown",value:typeof value==="number"&&Number.isFinite(value)?value:null};
 });
}
export function manualThreshold(input:string):number|null{
 const s=input.trim();
 if(!/^-?\d{1,5}(?:\.[05])?$/.test(s))return null;
 const n=Number(s);return Number.isFinite(n)?n:null;
}
export function summarizeHistory(rows:Row[],line:number|null){
 const values=rows.map(r=>r.value).filter((v):v is number=>v!==null);
 const n=values.length;
 return {n,missing:rows.length-n,mean:n?values.reduce((a,b)=>a+b,0)/n:null,min:n?Math.min(...values):null,max:n?Math.max(...values):null,above:line===null?null:values.filter(v=>v>line).length,equal:line===null?null:values.filter(v=>v===line).length,below:line===null?null:values.filter(v=>v<line).length};
}
