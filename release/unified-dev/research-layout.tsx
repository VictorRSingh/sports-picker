import {notFound} from "next/navigation";
import {cookies} from "next/headers";
import {config,COOKIE,validSession} from "@/lib/unifiedAuth";
import PicksDock from "@/components/research/PicksDock";
import {PlayerPhotos} from "@/components/research/UnifiedPlayerAvatar";
import WorkspaceNav from "@/components/research/WorkspaceNav";
export const dynamic="force-dynamic";
export default async function ResearchLayout({children}:{children:React.ReactNode}){
 if(process.env.SPORTS_RESEARCH_PRIVATE_PREVIEW!=="1")notFound();
 const c=config(),signedIn=!!c&&validSession((await cookies()).get(COOKIE)?.value,c);
 return <div className="sp-shell mx-auto max-w-5xl"><WorkspaceNav signedIn={signedIn}/><PlayerPhotos>{children}<PicksDock/></PlayerPhotos></div>;
}
