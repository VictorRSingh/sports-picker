"use client";
import {usePathname} from "next/navigation";
import Link from "next/link";
const items=[{name:"Today’s Picks",href:"/research-preview/today"},{name:"Matchups",href:"/research-preview"},{name:"Player props",href:"/research-preview/prices"},{name:"History",href:"/research-preview/saved"}];
export default function WorkspaceNav({signedIn=false}:{signedIn?:boolean}){
 const path=usePathname(),lab=path.startsWith("/research-preview/bettor-lab");
 return <header className="mb-5 border-b border-slate-700/60 pb-3">
 <div className="flex flex-wrap items-center justify-between gap-3 py-3">
 <Link href="/research-preview/today" className="sp-brand"><span className="sp-brand-mark" aria-hidden="true"><i/><i/><i/></span><span><span className="block text-2xl font-black leading-tight">Sports Picker</span><span className="block text-xs text-slate-400">Research workspace</span></span></Link>
 <div className="flex items-center gap-2 text-xs"><span className="rounded-full border border-slate-700 px-3 py-1.5 text-slate-300">Development preview</span>{signedIn?<form action="/api/owner-session" method="post"><input type="hidden" name="action" value="logout"/><button type="submit" className="sp-nav-link">Sign out</button></form>:<a href="/owner-login" className="sp-nav-link">Owner sign in</a>}</div></div>
 <nav aria-label="Research navigation" className="flex flex-wrap items-center gap-1">{items.map(item=><Link key={item.href} href={item.href} aria-current={path===item.href?"page":undefined} className="sp-nav-link">{item.name}</Link>)}<a href="/research-preview/bettor-lab" aria-current={lab?"page":undefined} className="sp-nav-link"><span aria-hidden="true" className="mr-1">◆</span>Bettor Lab <span className="ml-1 text-[10px] text-slate-400">{signedIn?"Owner":"Private"}</span></a></nav>
 </header>;
}
