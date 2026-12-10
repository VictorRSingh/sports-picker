import {notFound} from "next/navigation";
import PicksDock from "@/components/research/PicksDock";
import WorkspaceNav from "@/components/research/WorkspaceNav";
export const dynamic="force-dynamic";
export default function ResearchLayout({children}:{children:React.ReactNode}){
 if(process.env.SPORTS_RESEARCH_PRIVATE_PREVIEW!=="1")notFound();
 return <div className="sp-shell mx-auto max-w-5xl"><WorkspaceNav/>{process.env.SPORTS_DESKTOP_RESEARCH==="1"&&<div className="my-2 flex justify-end"><a className="sp-nav-link" href="/research-preview/bettor-lab">Bettor Lab</a></div>}{children}<PicksDock/></div>;
}
