"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {type Selection,selectionKey,selectionLimit,decodeSelections,validSelection,selectionResult,summarizeSelections} from "@/lib/researchSelections";
import {manualThreshold} from "@/lib/researchGameHistory";
import {formatNumber,metricLabel} from "@/lib/researchPresentation";
const change="research-selections-updated";
const field="mt-1 block w-full min-h-10 min-w-0 rounded-lg border border-slate-600 bg-slate-950/40 px-3 py-2 text-sm";
export function useSelections(){
 const [items,setItems]=useState<Selection[]>([]),[ready,setReady]=useState(false),[error,setError]=useState("");
 useEffect(()=>{
  const refresh=()=>{try{setItems(decodeSelections(localStorage.getItem(selectionKey)));setReady(true);setError("")}catch{setReady(false);setError("Browser storage unavailable.")}};
  refresh();window.addEventListener("storage",refresh);window.addEventListener(change,refresh);
  return()=>{window.removeEventListener("storage",refresh);window.removeEventListener(change,refresh)};
 },[]);
 function update(fn:(old:Selection[])=>Selection[]){
  try{const next=fn(decodeSelections(localStorage.getItem(selectionKey)));if(next.length>selectionLimit||!next.every(validSelection)){setError("Invalid record or storage limit reached.");return false}
   localStorage.setItem(selectionKey,JSON.stringify(next));setItems(next);setError("");window.dispatchEvent(new Event(change));return true;
  }catch{setError("Could not save browser research record.");return false}
 }
 return {items,ready,error,update};
}
export function RecordSelection({league,event,player,name,metrics}:{league:"NBA"|"NFL";event:string;player:string;name:string;metrics:string[]}){
 const {ready,error,update}=useSelections();
 const [group,setGroup]=useState("Research session"),[metric,setMetric]=useState(metrics[0]??""),[side,setSide]=useState<"over"|"under">("over"),[input,setInput]=useState(""),[notice,setNotice]=useState("");
 const line=manualThreshold(input);
 const valid=ready&&metrics.includes(metric)&&group.trim().length>0&&line!==null;
 return <details className="mt-4 rounded-xl border border-slate-700/70 bg-slate-950/25 p-4">
 <summary className="cursor-pointer font-semibold text-blue-200">Record a research selection</summary>
 <p className="mt-2 text-xs text-slate-400">Manually record a threshold for later review. No order placement, odds estimate, or automated settlement. Stored only in this browser.</p>
 <form className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4" onSubmit={e=>{e.preventDefault();setNotice("");if(!valid||line===null)return;const id=globalThis.crypto?.randomUUID?.();if(!id){setNotice("Secure browser context required to save a record.");return}const row:Selection={id,group:group.trim(),league,event,player,name,metric,side,line,quoteId:null,book:"Manual entry",recordedAt:new Date().toISOString(),observed:null,observedAt:null};if(update(old=>[...old,row])){setNotice("Research selection recorded.");setInput("")}}}>
 <label className="col-span-2 text-xs text-slate-300">Research group<input value={group} onChange={e=>setGroup(e.target.value)} maxLength={80} required className={field}/></label>
 <label className="col-span-2 text-xs text-slate-300">Statistic<select value={metric} onChange={e=>setMetric(e.target.value)} className={field}>{metrics.map(m=><option key={m} value={m}>{metricLabel(m)}</option>)}</select></label>
 <label className="text-xs text-slate-300">Side<select value={side} onChange={e=>setSide(e.target.value==="under"?"under":"over")} className={field}><option value="over">Over</option><option value="under">Under</option></select></label>
 <label className="text-xs text-slate-300">Line<input value={input} onChange={e=>setInput(e.target.value)} inputMode="decimal" maxLength={8} required placeholder="40.5" className={field}/></label>
 <button disabled={!valid} type="submit" className="col-span-2 self-end min-h-10 rounded-lg bg-blue-500/20 px-4 py-2 text-sm font-semibold text-blue-200 disabled:opacity-40">Save research record</button>
 </form>
 {(notice||error)&&<p className="mt-2 text-xs text-slate-300" role="status">{error||notice}</p>}
 <Link href="/research-preview/saved#selection-tracker" className="mt-3 inline-block text-sm text-blue-200 underline">Open selection tracker</Link>
 </details>
}
function OutcomeEditor({item,update}:{item:Selection;update:(fn:(old:Selection[])=>Selection[])=>boolean}){
 const [value,setValue]=useState(item.observed===null?"":String(item.observed));
 return <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();const raw=value.trim(),n=Number(raw);if(raw&&!/^-?\d{1,6}(?:\.\d{1,3})?$/.test(raw))return;if(raw&&(!Number.isFinite(n)||Math.abs(n)>100000))return;update(old=>old.map(x=>x.id===item.id?{...x,observed:raw?n:null,observedAt:raw?new Date().toISOString():null}:x))}}>
 <label className="min-w-28 flex-1 text-xs text-slate-300">Observed statistic (manual)<input value={value} onChange={e=>setValue(e.target.value)} inputMode="decimal" maxLength={12} className={field} placeholder="Pending"/></label>
 <button type="submit" className="min-h-10 rounded-lg border border-slate-600 px-3 py-2 text-xs">Update result</button>
 </form>
}
export function SelectionTracker(){
 const {items,ready,error,update}=useSelections();
 const groups=[...new Set(items.map(s=>s.group))];
 const total=summarizeSelections(items);
 return <section id="selection-tracker" className="scroll-mt-24 rounded-xl border border-slate-700 bg-[#121d2e] p-4 space-y-4">
 <div><h2 className="text-lg font-semibold">Research selection tracker</h2><p className="mt-1 text-xs text-slate-400">Organize manually recorded lines and observed results. Browser-only records are separate from the database review and model validation trial. They are not sportsbook settlement.</p></div>
 {error&&<p role="alert" className="text-sm text-amber-200">{error}</p>}
 <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{Object.entries(total).map(([label,n])=><div key={label} className="rounded-lg bg-slate-950/40 p-3"><p className="text-xs capitalize text-slate-400">{label}</p><p className="text-xl font-bold tabular-nums">{n}</p></div>)}</div>
 {ready&&!items.length&&<p className="text-sm text-slate-400">No records yet. Record a research selection from a player detail screen.</p>}
 {groups.map(group=>{const members=items.filter(s=>s.group===group),counts=summarizeSelections(members);return <section key={group} className="rounded-lg border border-slate-700 p-3 space-y-3"><h3 className="font-semibold break-words">{group}</h3><p className="text-xs text-slate-400">{members.length} records · {counts.matching} matching · {counts.opposite} opposite · {counts.equal} equal · {counts.pending} pending</p><div className="grid gap-2 sm:grid-cols-2">{members.map(s=><article key={s.id} className="rounded-lg bg-slate-950/35 p-3 min-w-0"><div className="flex justify-between gap-2"><strong className="break-words">{s.name}</strong><button type="button" aria-label={"Remove "+s.name+" "+metricLabel(s.metric)} onClick={()=>update(old=>old.filter(x=>x.id!==s.id))} className="text-xs underline">Remove</button></div><p className="text-sm">{s.league} · {metricLabel(s.metric)} · {s.side} {formatNumber(s.line)}</p><p className="text-xs text-slate-400">{s.book} · {new Date(s.recordedAt).toLocaleString()}</p><p className="mt-2 text-sm">Observed: {formatNumber(s.observed)} · {selectionResult(s)}</p><OutcomeEditor item={s} update={update}/><Link className="mt-2 inline-block text-xs text-blue-200 underline" href={s.quoteId?"/research-preview/prices?"+new URLSearchParams({league:s.league,event:s.event,player:s.player})+"#player-context":"/research-preview?"+new URLSearchParams({league:s.league,event:s.event,player:s.player,view:"roster"})+"#player-evidence"}>Review player history</Link></article>)}</div></section>})}
 </section>
}
