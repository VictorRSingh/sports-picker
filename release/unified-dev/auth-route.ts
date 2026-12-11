import {config,issue,passwordMatches,sessionCookie,originAllowed,makeLimiter,destination,loginPath} from "@/lib/unifiedAuth";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const allow=makeLimiter();
const noStore={"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"};
function respond(status:number){return new Response(null,{status,headers:noStore});}
function redirect(path:string,cookie?:string){return new Response(null,{status:303,headers:{...noStore,Location:path,...(cookie?{"Set-Cookie":cookie}:{})}});}
async function fields(request:Request){
 if(request.headers.get("content-type")?.split(";")[0]!=="application/x-www-form-urlencoded")throw Error("invalid content type");
 const reader=request.body?.getReader();if(!reader)throw Error("missing body");
 let total=0;const chunks:Uint8Array[]=[];
 try{while(true){const r=await reader.read();if(r.done)break;total+=r.value.length;if(total>2048){await reader.cancel();throw Error("body too large");}chunks.push(r.value);}}finally{reader.releaseLock();}
 const p=new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
 if(p.getAll("action").length!==1||p.getAll("password").length>1||p.getAll("target").length>1||[...p.keys()].some(k=>k!=="action"&&k!=="password"&&k!=="target"))throw Error("invalid fields");
 return p;
}
export async function POST(request:Request){
 const c=config();if(!c)return respond(404);
 if(!originAllowed(request))return respond(403);
 let p:URLSearchParams;try{p=await fields(request);}catch{return respond(400);}
 if(p.get("action")==="logout"&&!p.has("password")&&!p.has("target"))return redirect("/owner-login",sessionCookie("",true));
 if(p.get("action")!=="login")return respond(400);
 if(!allow())return respond(429);
 if(!passwordMatches(p.get("password"),c))return redirect(loginPath(p.get("target"),true));
 return redirect(destination(p.get("target")),sessionCookie(issue(c)));
}
