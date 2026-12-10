// Read-only external collection; archive separate from PropLine and never auto-promote.
import * as cheerio from 'cheerio';
import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {parseCoversProps} from '../src/lib/coversProps.ts';
import {torontoDateTime} from './scheduler.mjs';
const [input,output]=process.argv.slice(2);
if(!input||!output)throw Error('usage: node --experimental-strip-types bettor-lab/collect-covers.mts CAPTURE.json COVERS.json');
const source=JSON.parse(await readFile(input,'utf8'));
const day=torontoDateTime(new Date()).day;
if(source.date!==day||!Array.isArray(source.odds?.rows)||!Array.isArray(source.lineups?.payload?.games))throw Error('current source capture required');
const slug=(s:string)=>s.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const names=new Map<string,Set<string>>();
const lineupIds=new Set<string>();
for(const game of source.lineups.payload.games){
 if(game.game_date!==day)continue;
 for(const team of game.teams??[])for(const player of team.players??[]){
  if(typeof player.player_id==='string'&&source.crosswalk?.[player.player_id])lineupIds.add(player.player_id);
 }
}
const allPricedIds=new Set<string>();
for(const q of source.odds.rows){
 if(!q.player_id||typeof q.provider_name!=='string'||torontoDateTime(q.commence_time).day!==day)continue;
 allPricedIds.add(q.player_id);
 if(!lineupIds.has(q.player_id))continue;
 const ids=names.get(slug(q.provider_name))??new Set<string>();ids.add(q.player_id);names.set(slug(q.provider_name),ids);
}
if(!names.size)throw Error('no priced players with a current mapped lineup');
const base='https://www.covers.com';
const index=base+'/sport/basketball/nba/player-props';
async function fetchPage(url:string){
 const response=await fetch(url,{headers:{'User-Agent':'SportsPickerResearch/1.0',Accept:'text/html'},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('HTTP '+response.status);
 const reader=response.body?.getReader();if(!reader)throw Error('no body');
 const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8*1024*1024)throw Error('response too large');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
 return Buffer.concat(chunks).toString('utf8');
}
const links=new Map<string,Set<string>>();
const discovery:any[]=[],entries:any[]=[],missing:any[]=[],failed:any[]=[];
let stopped:string|null=null;
const pause=()=>new Promise(r=>setTimeout(r,1000));
function collectLinks(html:string){
 const $=cheerio.load(html);
 $('[href],[data-href],[data-url]').each((_,el)=>{
  for(const attr of ['href','data-href','data-url']){
   const raw=$(el).attr(attr);if(!raw)continue;
   try{
    const u=new URL(raw,base);
    if(!['www.covers.com','covers.com'].includes(u.hostname)||u.protocol!=='https:'||u.port||u.username||u.password)continue;
    const m=u.pathname.match(/^\/sport\/basketball\/nba\/players\/(\d+)\/([a-z0-9-]+)\/?$/i);
    if(!m||!names.has(m[2]))continue;
    const urls=links.get(m[2])??new Set<string>();
    urls.add(base+'/sport/basketball/nba/players/'+m[1]+'/'+m[2]);links.set(m[2],urls);
   }catch{}
  }
 });
}
async function discover(url:string){
 await pause();
 try{const before=links.size;collectLinks(await fetchPage(url));discovery.push({url,added:links.size-before,total:links.size});}
 catch(e){const message=String(e);discovery.push({url,error:message});if(/HTTP (403|429)/.test(message))stopped=message;}
}
await discover(index);
// Roster directory pages provide player profile URLs independently of the featured props list.
for(const letter of 'abcdefghijklmnopqrstuvwxyz'){
 if(stopped||[...names.keys()].every(n=>links.get(n)?.size===1))break;
 await discover(base+'/sport/basketball/nba/players/'+letter);
}
console.error(JSON.stringify({stage:'discovery',pricedPlayers:allPricedIds.size,lineupPlayers:lineupIds.size,targets:names.size,matched:[...names.keys()].filter(n=>links.get(n)?.size===1).length,stopped}));
for(const [name,ids] of names){
 const urls=links.get(name);
 if(ids.size!==1||urls?.size!==1){missing.push({name,reason:'no unique player mapping'});continue;}
 if(stopped){missing.push({name,reason:'collection stopped'});continue;}
 const url=[...urls][0],playerId=[...ids][0];
 await new Promise(r=>setTimeout(r,1000));
 try{
 const html=await fetchPage(url),parsed=parseCoversProps(html);
 entries.push({name,playerId,url,fetchedAt:new Date().toISOString(),htmlSha256:createHash('sha256').update(html).digest('hex'),...parsed});
 }catch(e){const message=String(e);failed.push({name,url,message});if(/HTTP (403|429)/.test(message))stopped=message;}
}
const result={version:1,source:'Covers.com',day,capturedAt:new Date().toISOString(),scope:'unverified reference evidence; event identity, freshness and sportsbook must be validated before use',pricedPlayers:allPricedIds.size,lineupPlayers:lineupIds.size,discovery,entries,missing,failed,stopped};
await writeFile(output,JSON.stringify(result,null,2),{flag:'wx',mode:0o600});
console.log(JSON.stringify({day,pricedPlayers:allPricedIds.size,lineupPlayers:lineupIds.size,playersRequested:names.size,uniqueProfiles:[...names.keys()].filter(n=>links.get(n)?.size===1).length,playersFetched:entries.length,playersWithMarkets:entries.filter(e=>e.markets.length).length,mainLines:entries.reduce((n,e)=>n+e.mainLines.length,0),explicitProlinePlusPlayers:entries.filter(e=>e.prolinePlusListed).length,missing:missing.length,failed:failed.length,stopped,output},null,2));
