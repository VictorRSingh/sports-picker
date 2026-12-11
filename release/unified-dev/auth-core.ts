import {createHash,createHmac,randomBytes,timingSafeEqual,scryptSync} from "node:crypto";
const hex=/^[a-f0-9]{64}$/;
const base64=/^[A-Za-z0-9_-]{43}$/;
export const COOKIE="sp_unified_dev_session";
export const TTL=8*60*60;
export const ORIGIN="http://127.0.0.1:3014";
export type Config={passwordHash?:string;passwordScrypt?:string;sessionKey:string};
const scryptFormat=/^[a-f0-9]{32}:[a-f0-9]{64}$/;
export function config(env:NodeJS.ProcessEnv=process.env):Config|null{
 const passwordHash=env.SPORTS_UNIFIED_PASSWORD_SHA256??"",sessionKey=env.SPORTS_UNIFIED_SESSION_KEY??"";
 const passwordScrypt=env.SPORTS_UNIFIED_PASSWORD_SCRYPT;
 if(env.SPORTS_UNIFIED_DEV!=="1"||!hex.test(sessionKey))return null;
 if(passwordScrypt!==undefined)return scryptFormat.test(passwordScrypt)&&!passwordHash?{passwordScrypt,sessionKey}:null;
 return hex.test(passwordHash)&&passwordHash!==sessionKey?{passwordHash,sessionKey}:null;
}
const equals=(a:string,b:string)=>a.length===b.length&&timingSafeEqual(Buffer.from(a,"utf8"),Buffer.from(b,"utf8"));
export function passwordMatches(password:unknown,c:Config){
 if(typeof password!=="string")return false;
 if(c.passwordScrypt){
  if(!scryptFormat.test(c.passwordScrypt)||Array.from(password).length<16||Array.from(password).length>128||Buffer.byteLength(password)>512||/[\u0000-\u001f\u007f]/.test(password))return false;
  const [salt,expected]=c.passwordScrypt.split(":");
  const actual=scryptSync(password,Buffer.from(salt,"hex"),32,{N:32768,r:8,p:1,maxmem:64*1024*1024}).toString("hex");
  return equals(actual,expected);
 }
 return typeof c.passwordHash==="string"&&base64.test(password)&&equals(createHash("sha256").update(password).digest("hex"),c.passwordHash);
}
const signature=(body:string,c:Config)=>createHmac("sha256",Buffer.from(c.sessionKey,"hex")).update(body).digest("base64url");
export function issue(c:Config,now=Date.now()){
 const exp=Math.floor(now/1000)+TTL,body="v1."+exp+"."+randomBytes(32).toString("base64url");
 return body+"."+signature(body,c);
}
export function validSession(token:unknown,c:Config,now=Date.now()){
 if(typeof token!=="string"||token.length>128)return false;
 const [v,exp,nonce,mac,...extra]=token.split(".");
 if(extra.length||v!=="v1"||!/^\d{10}$/.test(exp??"")||!base64.test(nonce??"")||!base64.test(mac??""))return false;
 const seconds=Math.floor(now/1000),expires=Number(exp);
 return expires>seconds&&expires<=seconds+TTL&&equals(mac,signature(v+"."+exp+"."+nonce,c));
}
// HTTP is deliberately allowed ONLY for the isolated loopback preview through SSH.
// Never use this development cookie policy for an Internet deployment.
export function sessionCookie(token:string,clear=false){
 return COOKIE+"="+token+"; Path=/; HttpOnly; SameSite=Strict; Max-Age="+(clear?0:TTL);
}
export function originAllowed(request:Request){
 return request.headers.get("origin")===ORIGIN&&request.headers.get("host")==="127.0.0.1:3014";
}
export function makeLimiter(limit=10,windowMs=15*60*1000){
 let start=0,count=0;
 return (now=Date.now())=>{if(now<start||now-start>=windowMs){start=now;count=0;}if(count>=limit)return false;count++;return true;};
}

export function destination(value:unknown){
 return value==="shadow"?"/research-preview/bettor-lab/shadow":value==="history"?"/research-preview/bettor-lab/retrospective":"/research-preview/bettor-lab";
}
export function loginPath(value:unknown,failed=false){const target=value==="shadow"||value==="history"?value:"daily";return "/owner-login?"+new URLSearchParams({target,...(failed?{failed:"1"}:{})});}
