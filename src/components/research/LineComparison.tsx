"use client";
import {useState} from "react";
import {compareQuotes,recentCounts,type MarketQuote} from "@/lib/researchMarketCards";
import {formatNumber} from "@/lib/researchPresentation";
const books:Record<string,string>={draftkings:"DraftKings",fanduel:"FanDuel",betmgm:"BetMGM",betrivers:"BetRivers",bovada:"Bovada"};
function price(rows:MarketQuote[]){
 const values=[...new Set(rows.map(r=>r.american_price))];
 return values.length===0?"—":values.length>1?"Conflict":values[0]>0?"+"+values[0]:String(values[0]);
}
function stamp(s:string|null){
 if(!s||!Number.isFinite(Date.parse(s)))return "Unknown";
 return new Intl.DateTimeFormat("en-CA",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:"America/Toronto"}).format(new Date(s))+" ET";
}
function Counts({history,line}:{history:unknown[];line:number}){
 const c=recentCounts(history,line);
 return <span className="tabular-nums">{c.n?c.above+" above / "+c.equal+" equal / "+c.below+" below":"No observations"}{c.n>0&&<span className="block text-[11px] text-slate-400">n={c.n} · observed, not predicted</span>}</span>
}
export default function LineComparison({quotes,history}:{quotes:MarketQuote[];history:unknown[]}){
 const [manual,setManual]=useState("");
 const rows=compareQuotes(quotes);
 const valid=manual.trim()!==""&&/^-?\d{1,5}(?:\.[05])?$/.test(manual)&&Math.abs(Number(manual))<=100000;
 return <details className="rounded-lg border border-slate-700/80 bg-slate-950/25 p-3">
 <summary className="cursor-pointer text-sm font-semibold text-blue-200">Compare sportsbook lines · {new Set(rows.map(r=>r.bookmaker)).size} books</summary>
 <p className="mt-2 text-xs leading-relaxed text-slate-400">Saved quotes only. Separate snapshots and live states are never merged. Missing sides are unavailable, not zero. Settlement rules unverified.</p>
 <div className="mt-3 space-y-2">
 {rows.map((r,i)=><div key={i} className="rounded-lg border border-slate-700/60 p-2 text-xs">
 <div className="flex flex-wrap items-center justify-between gap-1"><strong>{books[r.bookmaker]??r.bookmaker}</strong><span className="text-slate-400">{r.live===true?"Live at capture":r.live===false?"Pregame at capture":"Game state unknown"}</span></div>
 <div className="mt-2 grid grid-cols-3 gap-2 text-center"><div><p className="text-slate-400">Line</p><p className="font-semibold tabular-nums">{formatNumber(r.line)}</p></div><div><p className="text-slate-400">Over</p><p className="font-semibold tabular-nums">{price(r.over)}</p></div><div><p className="text-slate-400">Under</p><p className="font-semibold tabular-nums">{price(r.under)}</p></div></div>
 <p className="mt-2 text-slate-300"><Counts history={history} line={r.line}/></p>
 <p className="mt-1 text-[11px] text-slate-400">Market: {stamp(r.sourceUpdatedAt)} · Captured: {stamp(r.fetchedAt)}</p>
 </div>)}
 {!rows.length&&<p className="text-xs text-slate-400">No comparable captured over/under quotes.</p>}
 </div>
 <div className="mt-3 border-t border-slate-700 pt-3">
 <label className="block text-xs font-medium text-slate-300">Compare your own threshold<input type="text" inputMode="decimal" maxLength={8} value={manual} onChange={e=>setManual(e.target.value)} placeholder="e.g. 40.5" className="mt-1 block min-h-10 w-full rounded-md border border-slate-600 bg-slate-950/40 px-2 py-1 text-sm"/></label>
 <div className="mt-2 text-xs text-slate-300" aria-live="polite">{valid?<Counts history={history} line={Number(manual)}/>:manual?"Enter a whole or half-point line.":"Use a manually observed line to compare historical counts."}</div>
 <p className="mt-1 text-[11px] text-slate-400">Manual input is not a captured offer and is not saved.</p>
 </div>
 </details>
}
