// Run inside network-isolated candidate. The ephemeral password is passed over stdin.
import {readFileSync} from 'node:fs';
import {request as httpRequest} from 'node:http';
import assert from 'node:assert/strict';
const password=readFileSync(0,'utf8').trim(),base='http://127.0.0.1:3003';
const privatePaths=['/research-preview/bettor-lab?cohort=recovery&day=2026-12-10','/research-preview/bettor-lab/retrospective','/research-preview/bettor-lab/shadow?day=2026-12-10'];
// Use the HTTP transport directly: fetch/Undici may normalize the Host header to
// the internal container port, unlike a browser using the SSH-forwarded port.
async function req(path,opts={}){
 const payload=opts.body==null?null:Buffer.from(String(opts.body),'utf8');
 return new Promise((resolve,reject)=>{
  const request=httpRequest(base+path,{method:opts.method??'GET',headers:{Host:'127.0.0.1:3014',...opts.headers,...(payload?{'Content-Length':payload.length}:{})}},response=>{
   const chunks=[];let size=0;
   response.on('data',chunk=>{size+=chunk.length;if(size>32*1024*1024){response.destroy(Error('Smoke response too large'));return;}chunks.push(chunk);});
   response.on('error',reject);
   response.on('end',()=>resolve({status:response.statusCode,headers:{get(name){const value=response.headers[name.toLowerCase()];return Array.isArray(value)?value[0]:value??null;}},text:async()=>Buffer.concat(chunks).toString('utf8')}));
  });
  request.setTimeout(15000,()=>request.destroy(Error('Smoke request timeout')));
  request.on('error',reject);
  request.end(payload??undefined);
 });
}
async function deny(path,cookie){
 const r=await req(path,{headers:cookie?{Cookie:cookie}:{}});
 assert.ok([303,307,308].includes(r.status),path+' expected login redirect, got '+r.status);
 assert.match(r.headers.get('location')??'',/\/owner-login\?target=(daily|history|shadow)$/);
 assert.doesNotMatch(await r.text(),/older-status-provisional|Late paper recovery/);
}
for(const p of privatePaths){await deny(p);await deny(p,'sp_unified_dev_session=forged');}
const home=await req('/research-preview/today');assert.equal(home.status,200);assert.equal(home.headers.get('referrer-policy'),'same-origin');const homeHtml=await home.text();assert.match(homeHtml,/Sports Picker/);assert.match(homeHtml,/Show NBA player photos/);
const login=await req('/owner-login');assert.equal(login.status,200);assert.equal(login.headers.get('referrer-policy'),'same-origin');assert.match(await login.text(),/Bettor Lab owner login/);
const deep=await req(privatePaths[2]);assert.match(deep.headers.get('location')??'',/target=shadow$/);
const loginDeep=await req('/owner-login?target=shadow');assert.match(await loginDeep.text(),/name="target" value="shadow"/);
const post=(action,password,origin='http://127.0.0.1:3014',cookie)=>req('/api/owner-session',{method:'POST',headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded',...(cookie?{Cookie:cookie}:{})},body:new URLSearchParams({action,...(password?{password}:{})})});
assert.equal((await post('login',password,'https://example.invalid')).status,403);
assert.equal((await post('login',password,'null')).status,403);
const wrongHost=await req('/api/owner-session',{method:'POST',headers:{Host:'127.0.0.1:3003',Origin:'http://127.0.0.1:3014','Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({action:'login',password})});
assert.equal(wrongHost.status,403,'incorrect Host must remain rejected');
const wrong=await post('login','wrong');assert.equal(wrong.status,303);assert.equal(wrong.headers.get('set-cookie'),null);
const success=await post('login',password);assert.equal(success.status,303);assert.equal(success.headers.get('location'),'/research-preview/bettor-lab');
const cookie=success.headers.get('set-cookie')??'';assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);
const pair=cookie.split(';')[0];
for(const [i,p] of privatePaths.entries()){
 const r=await req(p,{headers:{Cookie:pair}});assert.equal(r.status,200);
 const body=await r.text();assert.doesNotMatch(body,/Private shadow archive unavailable or invalid|No published shadow archive|Local archive unavailable|Historical report unavailable/);
 assert.match(body,[/Late paper recovery/,/30-day retrospective/,/Frozen estimates/][i]);assert.match(body,/Bettor Lab sections/);assert.match(body,/Sign out/);if(i===0){assert.match(body,/Eight bettor profiles/);for(const name of ['Conservative','Balanced','High Risk','Value','Role Player','Matchup','Contrarian','Random Control'])assert.ok(body.includes(name),'Missing bettor profile '+name);assert.match(body,/recorded legs/);assert.match(body,/Leg accuracy/);assert.match(body,/Performance tracker/);assert.match(body,/Profile comparison/);assert.match(body,/Daily performance history/);}
}
const shadow=await req(privatePaths[2],{headers:{Cookie:pair}});assert.equal(shadow.status,200);
const shadowHtml=await shadow.text();
for(const marker of ['Comparative performance','Player name or NBA ID','Apply filters','Observation pages','player identities named','Show NBA player photos'])assert.ok(shadowHtml.includes(marker),'Missing shadow UI: '+marker);
const empty=await req(privatePaths[2]+'&player=unmatched-smoke-player-999999',{headers:{Cookie:pair}});assert.equal(empty.status,200);assert.match(await empty.text(),/No observations match these filters/);
await deny(privatePaths[2]+'&player=unmatched-smoke-player-999999');
assert.equal((await req('/api/research/v1/events',{headers:{Cookie:pair}})).status,404);
assert.equal((await req('/research-preview/models',{headers:{Cookie:pair}})).status,404);
const logout=await post('logout',null,undefined,pair);assert.equal(logout.status,303);assert.match(logout.headers.get('set-cookie')??'',/Max-Age=0/);
await deny(privatePaths[2]);console.log('Public pages, private routes, login, logout, and excluded APIs verified');
