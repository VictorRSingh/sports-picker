"use client";
import {useState} from "react";
import Link from "next/link";
import {useSelections} from "@/components/research/SelectionTracker";
import {metricLabel,formatNumber} from "@/lib/researchPresentation";
export const picksGroup="My Picks";
export default function PicksDock(){
 const {items,ready,error,update}=useSelections(),[expanded,setExpanded]=useState(false);
 const picks=items.filter(p=>p.group===picksGroup&&p.observed===null);
 return <aside aria-label="My Picks" className="sp-picks-dock">
 <button type="button" aria-expanded={expanded} aria-controls="sp-picks-panel" onClick={()=>setExpanded(v=>!v)} className="sp-dock-toggle">
 <span className="sp-icon-tile" aria-hidden="true">◇</span><span className="flex-1 text-left"><strong>My Picks ({ready?picks.length:0})</strong><span className="block text-xs text-slate-400">Saved research selections</span></span><span className="sp-purple-pill">{expanded?"Close":"Open"} {expanded?"⌄":"⌃"}</span>
 </button>
 {expanded&&<div id="sp-picks-panel" className="space-y-3 px-4 pb-4"><p className="text-xs text-slate-400">Stored on this device. No wager placement or combined odds.</p>
 {error&&<p role="alert" className="text-xs text-amber-200">{error}</p>}
 {!picks.length&&<p className="rounded-xl border border-dashed border-violet-400/30 p-3 text-sm text-slate-400">Add a line and side from a player card to save it here.</p>}
 <div className="max-h-52 overflow-y-auto space-y-2">{picks.map(p=><div key={p.id} className="flex items-center gap-2 rounded-xl bg-black/30 border border-white/10 p-2.5"><div className="min-w-0 flex-1"><p className="font-semibold text-sm break-words">{p.name}</p><p className="text-xs text-slate-300 capitalize">{metricLabel(p.metric)} {p.side} {formatNumber(p.line)} · {p.league}</p><p className="text-[11px] text-slate-400">{p.book}</p></div><button type="button" aria-label={"Remove pick "+p.name+" "+p.metric} onClick={()=>update(old=>old.filter(x=>x.id!==p.id))} className="min-h-10 min-w-10 text-xl text-slate-300">×</button></div>)}</div>
 <Link href="/research-preview/saved#selection-tracker" className="sp-primary-button block text-center">Review saved picks &amp; results →</Link></div>}
 </aside>
}
