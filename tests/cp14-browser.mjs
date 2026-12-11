// Owner-run, fixture-only browser acceptance. Node 22+, npm and Chromium required.
// No production server, live data, credential loading or external browser navigation. Dependencies installed in temporary copy only.
import assert from "node:assert/strict";
import {spawn,execFileSync} from "node:child_process";
import {mkdtemp,readFile,writeFile,mkdir,copyFile,realpath,lstat,rm} from "node:fs/promises";
import {tmpdir,homedir} from "node:os";
import {join,dirname,resolve,relative} from "node:path";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import net from "node:net";
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const work=await mkdtemp(join(tmpdir(),"sports-cp14-"));
const localDay=t=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(t));
const stamp=new Date().toISOString(),day=localDay(stamp);
const future=new Date(Date.now()+86400000).toISOString(),futureDay=localDay(future);
const fixture=join(work,"fixtures"),app=join(work,"app");
const env={PATH:process.env.PATH,HOME:work,TMPDIR:work,NEXT_TELEMETRY_DISABLED:"1",NODE_ENV:"development"};
const children=new Set(),results=[],issues=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(fn,label,ms=90000)=>{let end=Date.now()+ms,last;while(Date.now()<end){try{const v=await fn();if(v)return v}catch(e){last=e}await sleep(150)}throw Error(label+": "+String(last??"timed out"))};
const hash=s=>createHash("sha256").update(s).digest("hex");
const json=async(name,value)=>{const raw=JSON.stringify(value);await writeFile(join(fixture,name),raw);return hash(raw)};
function launch(cmd,args,extra={}){const p=spawn(cmd,args,{cwd:app,env:{...env,...extra},detached:true,stdio:["ignore","pipe","pipe"]});children.add(p);let log="";p.stdout.on("data",x=>{log=(log+x).slice(-6000)});p.stderr.on("data",x=>{log=(log+x).slice(-6000)});p.on("error",e=>{log+=String(e)});return {p,log:()=>log}}
async function stop(child){if(!child?.p.pid)return;const p=child.p;try{process.kill(-p.pid,"SIGTERM")}catch{};for(let i=0;i<30&&p.exitCode===null&&p.signalCode===null;i++)await sleep(100);try{process.kill(-p.pid,"SIGKILL")}catch{}}
async function port(){const s=net.createServer();await new Promise((ok,bad)=>{s.once("error",bad);s.listen(0,"127.0.0.1",ok)});const n=s.address().port;await new Promise(ok=>s.close(ok));return n}
const stats={season:{n:10,mean:40,min:0,p25:20,median:40,p75:60,max:80,sd:20},last_five_appearances:{n:4,mean:42.5,min:0,max:80},preceding_ten_appearances:{n:5,mean:30}};
const player=(id,name,team,role)=>({provider_player_id:id,historical_player_id:id,provider_name:name,team,position:"WR",source_role:role,source_lineup_status:"unverified",research_state:"descriptive_only",history_rows:10,max_metric_observations:10,injury_reports:[],injury_interpretation:"unknown",performance:{receiving_yards:stats},workload:null});
const fixtureHistory=[10,20,30,40,50,0,null,40,80,50].map((v,i)=>({date:"2026-01-"+String(i+1).padStart(2,"0"),team:"AAA",metrics:{receiving_yards:v}}));
const players=[{...player("espn:111","Fixture Receiver","AAA","starter"),recent_observations:fixtureHistory},player("espn:222","Fixture Reserve","BBB","bench")];
const nbaPlayers=[["nba:333","Fixture Guard","LAL"],["nba:444","Fixture Forward","OKC"]].map(([id,name,team])=>({...player(id,name,team,"starter"),position:"G",performance:{pts:stats,reb:stats},recent_observations:fixtureHistory.map((x,i)=>({...x,team,metrics:{pts:name==="Fixture Guard"?[22,25,21,18,23,24,21,27,22,26][i]:[8,9,11,12,10,13,11,14,10,12][i],reb:5}}))}));
const nbaEvent=(event_id,teams,players)=>({league:"NBA",event_id,game_date:day,teams,coverage:{},lineup_freshness:{fetched_at:stamp},injury_freshness:{fetched_at:stamp},history_as_of_exclusive:day,players});
let server,browser,ws,receipt,profile,inspectPage;
try{
 await mkdir(app);await mkdir(fixture);
 // Preflight before the dependency install. Ubuntu's confined Chromium may not
 // be able to write a profile under the host's /tmp or use a synthetic HOME.
 const chromium=process.env.CP7E_CHROMIUM||["chromium","chromium-browser","google-chrome"].find(x=>{try{execFileSync("which",[x],{stdio:"ignore"});return true}catch{return false}});
 if(!chromium)throw Error("Chromium executable unavailable");
 profile=await mkdtemp(join(homedir(),"sports-cp14-browser-"));
 const debugPort=await port();
 browser=launch(chromium,["--headless","--disable-gpu","--disable-dev-shm-usage","--no-first-run","--no-default-browser-check","--disable-background-networking","--disable-sync","--disable-component-update","--remote-debugging-address=127.0.0.1","--remote-debugging-port="+debugPort,"--user-data-dir="+profile,"about:blank"],{HOME:homedir(),TMPDIR:tmpdir(),...(process.env.XDG_RUNTIME_DIR?{XDG_RUNTIME_DIR:process.env.XDG_RUNTIME_DIR}:{})});
 await wait(async()=>{if(browser.p.exitCode!==null||browser.p.signalCode!==null)throw Error("Chromium exited: "+browser.log());const r=await fetch("http://127.0.0.1:"+debugPort+"/json/version",{signal:AbortSignal.timeout(1500)});if(!r.ok)return false;const info=await r.json();return typeof info.Browser==="string"},"Chromium loopback debugging preflight",20000);
 results.push("Chromium loopback debugging preflight");
 console.log("Chromium preflight passed.");

 // Only tracked/unignored frontend inputs. Never copy environment files or private exports.
 const paths=execFileSync("git",["ls-files","--cached","--others","--exclude-standard","-z"],{cwd:root,encoding:"utf8",maxBuffer:16*1024*1024}).split("\0");
 const configs=new Set(["package.json","package-lock.json","next.config.ts","next-env.d.ts","postcss.config.mjs","tailwind.config.ts","tsconfig.json"]);
 for(const rel of new Set(paths)){
  if(!rel||(!configs.has(rel)&&!rel.startsWith("src/")&&!rel.startsWith("public/")))continue;
  if(rel.split("/").some(x=>x.startsWith(".")||/^(secrets?|credentials?|private|uploads|node_modules)$/i.test(x)))continue;
  if(/\.(pem|key|p12|sqlite|db|zip)$/i.test(rel))continue;
  const from=join(root,rel),to=join(app,rel);
  let st;try{st=await lstat(from)}catch{continue}
  if(!st.isFile()||st.isSymbolicLink()||st.size>32*1024*1024)continue;
  if(relative(root,await realpath(from)).startsWith(".."))throw Error("Unsafe source path");
  await mkdir(dirname(to),{recursive:true});await copyFile(from,to);
 }
 // Install from the checked-in lockfile in the disposable copy, never the live checkout.
 const deps=join(app,"node_modules");
 console.log("Installing locked dependencies in isolated temporary copy...");
 const userConfig=join(work,"npm-user.conf"),globalConfig=join(work,"npm-global.conf");
 await writeFile(userConfig,"",{mode:0o600});await writeFile(globalConfig,"",{mode:0o600});
 execFileSync("npm",["ci","--ignore-scripts","--no-audit","--no-fund","--registry=https://registry.npmjs.org"],{cwd:app,env:{...env,npm_config_userconfig:userConfig,npm_config_globalconfig:globalConfig,npm_config_cache:join(work,"npm-cache")},stdio:"inherit",timeout:300000});
 await lstat(join(deps,"next","dist","bin","next"));
 const researchHash=await json("research.json",{version:1,generated_at:stamp,scope:"CP14 synthetic fixture",leagues:{NFL:{state:"descriptive_only",predictions_enabled:false,odds_enabled:false},NBA:{state:"descriptive_only",predictions_enabled:false,odds_enabled:false},NHL:{state:"unsupported",predictions_enabled:false,odds_enabled:false},MLB:{state:"unsupported",predictions_enabled:false,odds_enabled:false}},events:[{league:"NFL",event_id:"123",game_date:day,teams:["AAA","BBB"],coverage:{},lineup_freshness:{fetched_at:stamp},injury_freshness:{fetched_at:stamp},history_as_of_exclusive:day,players},nbaEvent("456",["LAL","OKC"],nbaPlayers),nbaEvent("789",["DEN","SAC"],[{...nbaPlayers[0],provider_player_id:"nba:555",provider_name:"Fixture Other",team:"DEN",recent_observations:[]}])]});
 const quotes=[["draftkings","over","40.5",-110],["draftkings","under","40.5",-110],["fanduel","over","42.5",-115]].map(([bookmaker,side,line,american_price],i)=>({quote_id:hash(String(i)),event_id:"123",home_team:"BBB",away_team:"AAA",commence_time:future,player_id:"espn:111",provider_name:"Fixture Receiver",bookmaker,metric:"receiving_yards",side,line,american_price,source_updated_at:stamp,fetched_at:stamp,live:false}));
 const otherPlayer={...nbaPlayers[0],provider_player_id:"nba:555",provider_name:"Fixture Other",team:"DEN",recent_observations:[]};
 const nbaQuotes=[...nbaPlayers,otherPlayer].flatMap(p=>["over","under"].map(side=>({quote_id:hash(p.provider_player_id+side),event_id:p.provider_player_id==="nba:555"?"988":"987",home_team:p.provider_player_id==="nba:555"?"SAC":"OKC",away_team:p.provider_player_id==="nba:555"?"DEN":"LAL",commence_time:future,player_id:p.provider_player_id,provider_name:p.provider_name,bookmaker:"draftkings",metric:"pts",side,line:"20.5",american_price:-110,source_updated_at:stamp,fetched_at:stamp,live:false})));
 const oddsHash=await json("odds.json",{version:1,feeds:[{sport:"football_nfl",provider:"Fixture",fetched_at:stamp,rows:quotes},{sport:"basketball_nba",provider:"Fixture",fetched_at:stamp,rows:nbaQuotes}]});
 await json("price-context.json",{version:1,odds_sha256:oddsHash,research_sha256:researchHash,events:[{league:"NFL",event_id:"123",game_date:futureDay,roster_state:"roster_unavailable",players:[{...players[0],last_observed_team:"AAA",recent_observations:fixtureHistory}]},{league:"NBA",event_id:"987",game_date:futureDay,roster_state:"roster_unavailable",players:nbaPlayers},{league:"NBA",event_id:"988",game_date:futureDay,roster_state:"roster_unavailable",players:[otherPlayer]}]});
 await json("selection-review.json",{version:1,generated_at:stamp,records:[]});
 const emptyScore={n:0,brier:null,log_loss:null,ece:null,bins:[]};
 const historical=Object.entries({NBA:["pts","reb","ast","fg3m","stl","blk"],NFL:["passing_yards","rushing_yards","receiving_yards","receptions"]}).flatMap(([league,metrics])=>metrics.map(metric=>({league,metric,train_n:0,calibration_n:0,holdout_n:0,holdout_games:0,scores:{baseline:emptyScore,logistic_platt:emptyScore}})));
 await json("cp6-model-diagnostics.json",{version:1,generated_at:stamp,training_at:stamp,audit_at:stamp,trial_start:day,trial_end:day,candidate:"logistic_platt",prediction_display_allowed:false,validation_eligible:false,enrolled:0,scored:0,distinct_games:0,days:[],tasks:[],historical,blockers:["Synthetic fixture only"],scope:"CP7E fixture"});
 const p=await port(),base="http://127.0.0.1:"+p;

 async function start(enabled){server=launch(process.execPath,[join(deps,"next","dist","bin","next"),"dev","--hostname","127.0.0.1","--port",String(p)],{SPORTS_RESEARCH_PRIVATE_PREVIEW:enabled?"1":"0",SPORTS_RESEARCH_PROJECTION:join(fixture,"research.json")});await wait(async()=>{if(server.p.exitCode!==null)throw Error(server.log());try{await fetch(base+"/research-preview?league=NFL",{signal:AbortSignal.timeout(60000)});return true}catch{return false}},"Preview startup")}
 await start(false);
 for(const route of ["/research-preview?league=NFL","/research-preview/prices?league=NFL&event=123","/research-preview/saved","/research-preview/models"]){
  const r=await fetch(base+route,{signal:AbortSignal.timeout(60000)}),body=await r.text();
  assert.ok(!body.includes("Fixture Receiver")&&!body.includes("CP14 synthetic fixture")&&!body.includes("Synthetic fixture only"),"private fixture leaked");
  assert.ok(r.status===404||body.includes("NEXT_HTTP_ERROR_FALLBACK;404")||body.includes("NEXT_NOT_FOUND"),"disabled gate not confirmed: "+route);
 }
 results.push("Private preview disabled: four routes deny fixture access");
 await stop(server);await start(true);

 const targets=await (await fetch("http://127.0.0.1:"+debugPort+"/json/list")).json();
 const target=targets.find(t=>t.type==="page");assert.ok(target,"No Chromium page");
 ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((ok,bad)=>{ws.addEventListener("open",ok,{once:true});ws.addEventListener("error",bad,{once:true})});
 let seq=0;const pending=new Map();
 ws.addEventListener("message",e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const {ok,bad,timer}=pending.get(m.id);clearTimeout(timer);pending.delete(m.id);m.error?bad(Error(m.error.message)):ok(m.result)}else if(m.method==="Runtime.exceptionThrown"){issues.push(m.params.exceptionDetails.text)}else if(m.method==="Fetch.requestPaused"){const url=m.params.request.url;void cdp(url.startsWith(base+"/")?"Fetch.continueRequest":"Fetch.failRequest",url.startsWith(base+"/")?{requestId:m.params.requestId}:{requestId:m.params.requestId,errorReason:"BlockedByClient"}).catch(()=>{})}});
 function cdp(method,params={}){return new Promise((ok,bad)=>{const id=++seq;const timer=setTimeout(()=>{pending.delete(id);bad(Error("CDP timeout "+method))},30000);pending.set(id,{ok,bad,timer});ws.send(JSON.stringify({id,method,params}))})}
 async function ev(expression){const r=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description??r.exceptionDetails.text);return r.result.value}
 inspectPage=()=>ev("({url:location.href,text:document.body?.innerText.slice(-9000),inputs:[...document.querySelectorAll('input,select')].map(e=>({label:e.getAttribute('aria-label'),placeholder:e.getAttribute('placeholder'),value:e.value})),pressed:[...document.querySelectorAll('button[aria-pressed=true]')].map(e=>e.textContent)})");
 const waitText=async s=>wait(()=>ev("document.body?.innerText.replace(/\\s+/g,' ').includes("+JSON.stringify(s)+")"),"text "+s,20000);
 async function nav(path,expected){await cdp("Page.navigate",{url:base+path});await wait(()=>ev("location.pathname+location.search==="+JSON.stringify(path.split("#")[0])+"&&document.readyState==='complete'"),"document ready at "+path);await waitText(expected);await sleep(1000)}
 async function click(selector,contains){await wait(async()=>ev("(()=>{const e=[...document.querySelectorAll("+JSON.stringify(selector)+")].find(e=>e.getClientRects().length&&e.textContent.includes("+JSON.stringify(contains)+"));if(!e||e.disabled)return false;e.click();return true})()"),"click "+contains)}
 async function choose(selector,contains){
  await wait(async()=>{
   const state=await ev("(()=>{const e=[...document.querySelectorAll("+JSON.stringify(selector)+")].find(e=>e.getClientRects().length&&e.textContent.trim() === "+JSON.stringify(contains)+");if(!e||e.disabled)return false;if(e.getAttribute('aria-pressed')==='true')return true;e.click();return false})()");
   return state;
  },"pressed "+contains,20000);
 }
 async function field(selector,value){
  await wait(()=>ev("!!document.querySelector("+JSON.stringify(selector)+")"),"field "+selector,20000);
  const kind=await ev("document.querySelector("+JSON.stringify(selector)+").tagName");
  if(kind==="SELECT"){
   assert.ok(await ev("(()=>{const e=document.querySelector("+JSON.stringify(selector)+");Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,"+JSON.stringify(value)+");e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()"));
  }else{
   await ev("(()=>{const e=document.querySelector("+JSON.stringify(selector)+");e.scrollIntoView({block:'center'});e.focus();e.select();return true})()");
   await cdp("Input.insertText",{text:value});
  }
  await wait(()=>ev("document.querySelector("+JSON.stringify(selector)+")?.value==="+JSON.stringify(value)),"field value "+selector,20000);
 }
 async function noOverflow(){assert.ok(await ev("document.documentElement.scrollWidth<=window.innerWidth+2"),"horizontal page overflow")}
 await cdp("Page.enable");await cdp("Runtime.enable");await cdp("Fetch.enable",{patterns:[{urlPattern:"*"}]});
 for(const [w,h] of [[1440,900],[390,844]]){
  await cdp("Emulation.setDeviceMetricsOverride",{width:w,height:h,deviceScaleFactor:1,mobile:w===390});
  await nav("/research-preview?league=NBA","Fixture Guard");await waitText("Build Your Picks");await waitText("No matching saved lineup");await noOverflow();
  assert.equal(await ev("document.querySelectorAll('.sp-compact-prop').length"),2,"default NBA points should show one card per player");
  assert.ok(await ev("[...document.querySelectorAll('.sp-compact-prop')].every(e=>e.getAttribute('aria-label').endsWith('Points')&&!e.querySelector('.sp-line-editor')&&e.getBoundingClientRect().height<="+(w===390?270:200)+")"),"default compact cards should show only points and no editor");
  assert.ok(await ev("document.querySelector('.sp-compact-prop').getAttribute('aria-label')==='Fixture Guard Points'"),"higher historical over rate first");
  assert.ok(await ev("document.querySelector('.sp-compact-prop').innerText.includes('20.5')&&document.querySelector('.sp-compact-prop').innerText.includes('100%')"),"automatic captured threshold and rate");
  await field("select[aria-label='Comparison side']","under");
  await wait(()=>ev("document.querySelector('.sp-compact-prop').getAttribute('aria-label')==='Fixture Forward Points'"),"under reorder");
  await field("select[aria-label='Comparison side']","over");
  await wait(()=>ev("document.querySelector('.sp-compact-prop').getAttribute('aria-label')==='Fixture Guard Points'"),"over reorder");
  await field("select[aria-label='Sort props']","name");
  await wait(()=>ev("document.querySelector('.sp-compact-prop').getAttribute('aria-label')==='Fixture Forward Points'"),"alphabetical reorder");
  await click("a[aria-label='Next matchup']","›");await waitText("Fixture Other");await noOverflow();
  await click("a[aria-label='Previous matchup']","‹");await waitText("Fixture Guard");await noOverflow();
  await nav("/research-preview?league=NFL","Build Your Picks");await waitText("Fixture Receiver");await noOverflow();
  const card="article[aria-label='Fixture Receiver Receiving yards']";
  await waitText("2 of 4 observed values were above 40.5");
  await click(card+" button","Add to Picks");await waitText("My Picks (1)");
  await click(".sp-dock-toggle","My Picks");await waitText("Review saved picks & results");await noOverflow();
  await nav("/research-preview?league=NFL","My Picks (1)");await click(".sp-dock-toggle","My Picks");await waitText("Review saved picks & results");
  await click("button[aria-label='Remove pick Fixture Receiver receiving_yards']","×");await waitText("My Picks (0)");await click(".sp-dock-toggle","My Picks");
  await nav("/research-preview?league=NFL&date="+day+"&event=123","Fixture Reserve");await noOverflow();
  const reserve="article[aria-label='Fixture Reserve Receiving yards']";
  assert.ok(await ev("!document.querySelector("+JSON.stringify(reserve+" .sp-line-editor")+")"));
  await click(reserve+" .sp-line-display","Set line");
  await field(reserve+" input[placeholder='e.g. 40.5']","20.5");await click(reserve+" button","Done");
  await click(reserve+" button","Add to Picks");await waitText("My Picks (1)");
  await click(".sp-dock-toggle","My Picks");await click("button[aria-label='Remove pick Fixture Reserve receiving_yards']","×");await waitText("My Picks (0)");await click(".sp-dock-toggle","My Picks");
  await nav("/research-preview?league=NFL&event=123&view=roster","Fixture Reserve");await noOverflow();
  await field("select[name=role]","bench");await click("button","Apply filters");await waitText("1 of 2 listed players");assert.ok(!(await ev("document.body.innerText.includes('Fixture Receiver')")));await click("a","Reset filters");await waitText("Fixture Receiver");
  await click("a","Fixture Receiver");await waitText("Recent game history");await click("summary","Advanced statistics");await waitText("Season distribution");await noOverflow();
  const historySelector="section[aria-label='Receiving yards game history']";
  await choose(historySelector+" button","L10");await waitText("9 valid observations");
  await field(historySelector+" input","40");await waitText("3/9 past observations above 40");
  await choose(historySelector+" button","under");await waitText("4/9 past observations below 40");
  await nav("/research-preview/prices?league=NFL&event=123&player=espn%3A111","Recent game history");await noOverflow();
  await waitText("Player props");await waitText("2 of 4 observed values were above 40.5");
  await click(card+" .sp-line-display","Edit");await field("select[aria-label='Fixture Receiver Receiving yards line']","manual");await field(card+" input[placeholder='e.g. 40.5']","40");await waitText("2 of 4 observed values were above 40");await click(card+" button","Done");
  await click("summary","More stats & prices");await click("summary","Compare sportsbook lines");await waitText("DraftKings");await waitText("FanDuel");
  await choose("section[aria-label='Matchup market research'] button","Last 10");await waitText("3 of 9 observed values were above 40");
  await choose(historySelector+" button","L10");
  await waitText("9 valid observations");
  await field("section[aria-label='Receiving yards game history'] input","40");await waitText("3/9");await noOverflow();
  await nav("/research-preview/models?league=NFL","Synthetic fixture only");await noOverflow();
  await nav("/research-preview?league=NHL","Research unavailable");await noOverflow();
  results.push(w+"x"+h+": upcoming priced homepage without roster match, automatic captured line and historical sorting, NBA Points default, compact card height, matchup carousel, collapsed line editor, saved pick dock add/reload/remove, roster filters, history, manual threshold, model lab, unsupported league, overflow");
 }
 const contextFile=join(fixture,"price-context.json"),originalContext=await readFile(contextFile,"utf8");
 await writeFile(contextFile,JSON.stringify({...JSON.parse(originalContext),odds_sha256:"0".repeat(64)}));
 await nav("/research-preview?league=NBA","Historical context unavailable or out of sync");
 await waitText("20.5");
 assert.ok(await ev("[...document.querySelectorAll('.sp-compact-prop .sp-hit strong')].every(e=>e.textContent.trim()==='—')"),"mismatched context must not produce a rate");
 await writeFile(contextFile,originalContext);
 results.push("Mismatched price-context hash: captured lines visible, history suppressed");
 await nav("/research-preview?league=NFL&event=123&player=espn%3A111","Record a research selection");
 await click("summary","Record a research selection");await field("details form input[placeholder='40.5']","40.5");await click("button","Save research record");await waitText("Research selection recorded.");
 await nav("/research-preview/saved","Fixture Receiver");await field("#selection-tracker input","0");await click("button","Update result");await waitText("Observed: 0");await nav("/research-preview/saved","Observed: 0");await click("button","Remove");await waitText("No records yet.");
 results.push("Browser-local selection create, zero outcome, reload persistence, remove");
 await rm(join(fixture,"cp6-model-diagnostics.json"));await nav("/research-preview/models","private aggregate diagnostics export is not available");
 results.push("Missing model export fallback");
 assert.equal(issues.length,0,"Browser runtime exceptions: "+issues.join("; "));
 receipt={status:"passed",fixtureOnly:true,results,completedAt:new Date().toISOString()};console.log(JSON.stringify(receipt,null,2));
}catch(e){let page;try{page=await inspectPage?.()}catch{}receipt={status:"failed_or_blocked",fixtureOnly:true,results,issues,error:String(e),page,browserLog:browser?.log().slice(-4000),serverLog:server?.log().slice(-4000),completedAt:new Date().toISOString()};console.error(JSON.stringify({...receipt,serverLog:server?.log(),browserLog:browser?.log()},null,2));process.exitCode=1}
finally{ws?.close();await stop(browser);await stop(server);if(profile)await rm(profile,{recursive:true,force:true});await rm(work,{recursive:true,force:true});if(receipt){try{await writeFile(join(root,"data-foundation","cache","cp14-browser-status.json"),JSON.stringify(receipt,null,2)+"\n")}catch(e){console.error("Could not write QA receipt: "+String(e));process.exitCode=1}}}
