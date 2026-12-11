import {cookies} from "next/headers";
import {config,COOKIE,validSession} from "@/lib/unifiedAuth";
export const dynamic="force-dynamic";
export default async function LabLayout({children}:{children:React.ReactNode}){
 // Each page separately authorizes before reading private archives. This shell has no private data.
 const c=config();if(!c||!validSession((await cookies()).get(COOKIE)?.value,c))return <>{children}</>;
 return <div className="space-y-4">
 <section className="rounded-2xl border border-slate-700 bg-gradient-to-br from-[#251b40] to-[#111c30] p-4 sm:p-6">
 <p className="text-xs uppercase tracking-widest text-purple-300">Owner workspace · research only</p>
 <h1 className="mt-1 text-2xl font-bold">Bettor Lab</h1>
 <p className="mt-2 text-sm text-slate-300">Independent experiments, archived results and prospective model evaluation. No real-money transactions.</p>
 <nav aria-label="Bettor Lab sections" className="mt-4 grid gap-2 sm:grid-cols-3">
 {([{name:"V2 · Daily experiments",note:"Eight independent simulation profiles",href:"/research-preview/bettor-lab"},{name:"V3 · Shadow evaluation",note:"Frozen estimates and paired errors",href:"/research-preview/bettor-lab/shadow"},{name:"Historical analysis",note:"30-day retrospective",href:"/research-preview/bettor-lab/retrospective"}]).map(item=><a key={item.href} href={item.href} className="rounded-xl border border-slate-600 bg-slate-950/30 p-3 hover:border-purple-400"><strong className="block text-sm">{item.name}</strong><span className="mt-1 block text-xs text-slate-400">{item.note}</span></a>)}
 </nav></section>{children}</div>;
}
