import {notFound,redirect} from "next/navigation";
import {cookies} from "next/headers";
import {config,COOKIE,validSession,destination} from "@/lib/unifiedAuth";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export default async function OwnerLogin({searchParams}:{searchParams:Promise<{failed?:string;target?:string}>}){
 const c=config();if(!c)notFound();
 const q=await searchParams,target=q.target==="shadow"||q.target==="history"?q.target:"daily";
 if(validSession((await cookies()).get(COOKIE)?.value,c))redirect(destination(target));
 return <main className="sp-shell mx-auto max-w-md px-2 py-8 sm:py-16">
 <a className="sp-nav-link inline-block mb-4" href="/research-preview/today">← Back to Sports Picker</a>
 <section className="space-y-5 rounded-2xl border border-slate-700 bg-[#141c30] p-6 sm:p-8">
 <div className="sp-brand-mark" aria-hidden="true"><i/><i/><i/></div>
 <p className="text-xs uppercase tracking-widest text-purple-300">Private research workspace</p>
 <h1 className="text-2xl font-bold">Bettor Lab owner login</h1>
 <p className="text-sm text-slate-300">Sign in to access private simulations and model evaluation. Public research remains available without an account.</p>
 {q.failed==="1"&&<p role="alert" className="rounded-lg border border-red-900 bg-red-950/30 p-3 text-sm text-red-300">Incorrect owner password. Please try again.</p>}
 <form action="/api/owner-session" method="post" className="space-y-3">
 <input type="hidden" name="action" value="login"/><input type="hidden" name="target" value={target}/>
 <label className="block text-sm font-medium" htmlFor="password">Owner password</label>
 <input id="password" name="password" type="password" required maxLength={256} autoComplete="current-password" className="w-full rounded-lg border border-slate-600 bg-slate-950/50 p-3"/>
 <button className="w-full rounded-lg bg-purple-600 px-4 py-3 font-semibold text-white hover:bg-purple-500" type="submit">Sign in to Bettor Lab</button>
 </form><p className="text-xs text-slate-400">Development preview · sessions expire after eight hours.</p>
 </section></main>;
}
