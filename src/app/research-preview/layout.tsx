import Link from "next/link";
import {notFound} from "next/navigation";
export const dynamic="force-dynamic";
export default function ResearchLayout({children}:{children:React.ReactNode}){
 if(process.env.SPORTS_RESEARCH_PRIVATE_PREVIEW!=="1")notFound();
 return <div className="max-w-7xl mx-auto"><nav aria-label="Private research navigation" className="flex flex-wrap items-center gap-2 mb-5 border-b theme-border pb-3"><span className="text-sm font-semibold mr-2">Research workspace</span>{[["Matchups","/research-preview"],["Upcoming prices","/research-preview/prices"],["Saved players","/research-preview/saved"]].map(([label,href])=><Link key={href} href={href} className="rounded-lg theme-surface-raised px-3 py-2 text-sm theme-hover-surface">{label}</Link>)}</nav>{children}</div>
}
