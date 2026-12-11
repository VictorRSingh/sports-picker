"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
const showModels = false;
const items=[{name:"Today’s Picks",href:"/research-preview/today"},{name:"Matchups",href:"/research-preview"},{name:"Player props",href:"/research-preview/prices"},{name:"History",href:"/research-preview/saved"},...(showModels?[{name:"Model lab",href:"/research-preview/models"}]:[])];
export default function WorkspaceNav(){
 const path=usePathname();
 return <nav aria-label="Research navigation" className="sp-nav"><Link href="/research-preview/today" className="sp-brand"><span className="sp-brand-mark" aria-hidden="true"><i/><i/><i/></span><span><span className="block font-black text-xl sm:text-2xl leading-tight">Sports Picker</span><span className="block text-xs text-slate-400">Sports research &amp; prop analysis</span></span></Link><div className="sp-nav-links">{items.map(item=><Link key={item.href} href={item.href} aria-current={path===item.href?"page":undefined} className="sp-nav-link">{item.name}</Link>)}</div></nav>
}
