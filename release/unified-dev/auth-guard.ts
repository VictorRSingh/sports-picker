import "server-only";
import {cookies} from "next/headers";
import {notFound,redirect} from "next/navigation";
import {config,COOKIE,validSession,loginPath} from "./unifiedAuth";
export async function requireBettorOwner(target?:string){
 const c=config();
 if(!c)notFound();
 const token=(await cookies()).get(COOKIE)?.value;
 if(!validSession(token,c))redirect(loginPath(target));
}
