import {randomToken,validToken,validSubject} from './store.mjs';
export const SESSION='__Host-sp_owner_session',FLOW='__Host-sp_owner_flow';
const targets={daily:'/research-preview/bettor-lab',history:'/research-preview/bettor-lab/retrospective',shadow:'/research-preview/bettor-lab/shadow'};
export function cookie(name,value,maxAge){if(![SESSION,FLOW].includes(name)||!(validToken(value)||value==='')||![0,300,28800].includes(maxAge))throw Error('Invalid cookie');return name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+maxAge}
export class AuthService {
 constructor(store,provider,origin){
  const u=new URL(origin);if(u.protocol!=='https:'||u.origin!==origin||u.username||u.password)throw Error('HTTPS origin required');
  this.store=store;this.provider=provider;this.origin=origin
 }
 sameOrigin(request){return request.method==='POST'&&request.origin===this.origin&&request.host===new URL(this.origin).host}
 async start(request,sourceDigest,target){
  if(!this.sameOrigin(request))return {status:403};
  if(!Object.hasOwn(targets,target))return {status:400};
  if(!await this.store.limit(sourceDigest)){await this.store.event('rate-limited');return {status:429}}
  const state=randomToken(),binding=randomToken(),verifier=randomToken();
  await this.store.flow(state,binding,verifier,target);
  return {status:303,location:await this.provider.authorizationURL(state,verifier),cookies:[cookie(FLOW,binding,300)]}
 }
 async callback(params,binding,prior){
  if(!(params instanceof URLSearchParams)||params.getAll('state').length!==1||params.getAll('code').length!==1||params.getAll('iss').length>1||params.has('error')||!validToken(params.get('state'))||!params.get('code')||params.get('code').length>2048)return {status:400};
  const state=params.get('state'),flow=await this.store.consume(state,binding);
  if(!flow){await this.store.event('flow-rejected');return {status:403}}
  const clear=cookie(FLOW,'',0);
  let subject;try{subject=await this.provider.subject(params,state,flow.verifier)}catch{await this.store.event('login-denied');return {status:403,cookies:[clear]}}
  const token=validSubject(subject)?await this.store.issue(subject,prior):null;
  if(!token){await this.store.event('login-denied');return {status:403,cookies:[clear]}}
  return {status:303,location:targets[flow.target],cookies:[clear,cookie(SESSION,token,28800)]}
 }
 async logout(request,token){if(!this.sameOrigin(request))return {status:403};await this.store.revoke(token);return {status:303,location:'/owner-login',cookies:[cookie(SESSION,'',0)]}}
 async requireOwner(token){return await this.store.owner(token)}
}
