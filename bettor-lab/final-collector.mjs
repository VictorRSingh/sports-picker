import {createHash} from 'node:crypto';
const MAX_BYTES=8*1024*1024;
const sha=x=>createHash('sha256').update(x).digest('hex');
const iso=x=>typeof x==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
async function getJson(url,fetcher){
 const res=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{Accept:'application/json'}});
 if(!res.ok)throw Error('HTTP '+res.status);
 if(Number(res.headers.get('content-length'))>MAX_BYTES)throw Error('response too large');
 const chunks=[];let length=0;
 for await(const chunk of res.body){length+=chunk.length;if(length>MAX_BYTES)throw Error('response too large');chunks.push(chunk);}
 const raw=Buffer.concat(chunks);return {data:JSON.parse(raw.toString('utf8')),sha256:sha(raw)};
}
export async function collectFinalFeeds(run,{asOf=new Date().toISOString(),fetcher=fetch,maxGames=16}={}){
 const now=iso(asOf);
 if(!Number.isFinite(now)||run?.mode!=='simulation-only'||!Array.isArray(run.tickets)||!Number.isInteger(maxGames)||maxGames<1||maxGames>16)throw Error('invalid collection request');
 const games=new Map();
 for(const l of run.tickets.flatMap(t=>t.legs??[])){
  if(l.league!=='NBA'||!/^\d{10}$/.test(l.nbaGameId??'')||!Number.isFinite(iso(l.startsAt)))throw Error('invalid frozen NBA identity');
  const old=games.get(l.nbaGameId);
  if(old&&old!==l.startsAt)throw Error('conflicting frozen event starts');
  games.set(l.nbaGameId,l.startsAt);
 }
 if(games.size>maxGames)throw Error('game request cap');
 const boxscores=[],playByPlay=[],diagnostics=[];
 for(const [id,start] of games){
  if(now<iso(start)+2*3600000){diagnostics.push({id,state:'not-due'});continue;}
  try{
   const box=await getJson('https://cdn.nba.com/static/json/liveData/boxscore/boxscore_'+id+'.json',fetcher);
   if(box.data?.game?.gameId!==id)throw Error('box score identity mismatch');
   if(box.data.game.gameStatus!==3){diagnostics.push({id,state:'not-final'});continue;}
   const pbp=await getJson('https://cdn.nba.com/static/json/liveData/playbyplay/playbyplay_'+id+'.json',fetcher);
   if(pbp.data?.game?.gameId!==id)throw Error('play-by-play identity mismatch');
   boxscores.push(box.data);playByPlay.push(pbp.data);
   diagnostics.push({id,state:'final-response',boxSha256:box.sha256,pbpSha256:pbp.sha256});
  }catch(e){diagnostics.push({id,state:'unresolved',reason:String(e.message).slice(0,200)});}
 }
 return {version:1,asOf,source:'NBA liveData HTTPS',boxscores,playByPlay,diagnostics};
}
