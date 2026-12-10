// Descriptive concentration diagnostics for frozen virtual simulations.
export function exposure(run){
 if(run?.mode!=='simulation-only'||!Array.isArray(run.tickets))throw Error('simulation run required');
 const players=new Map(),games=new Map(),markets=new Map(),signatures=new Map(),profiles=new Set();
 let legs=0,tickets=0;
 function add(map,key,profile){const row=map.get(key)??{key,legs:0,profiles:new Set()};row.legs++;row.profiles.add(profile);map.set(key,row);}
 for(const t of run.tickets){
  if(typeof t.profile!=='string'||profiles.has(t.profile)||!Array.isArray(t.legs))throw Error('invalid ticket identity');
  profiles.add(t.profile);
  if(t.state==='no-bet'){if(t.legs.length)throw Error('no-bet has legs');continue;}
  if(t.state!=='virtual-ticket'||!t.legs.length)throw Error('invalid virtual ticket');
  tickets++;
  const keys=[];
  for(const l of t.legs){
   if(!l.playerId||!l.eventId||!l.metric||!Number.isFinite(l.line)||!['over','under'].includes(l.side))throw Error('invalid leg identity');
   const k=JSON.stringify([l.eventId,l.playerId,l.metric,l.line,l.side]);keys.push(k);
   add(players,l.playerId,t.profile);add(games,l.eventId,t.profile);add(markets,k,t.profile);legs++;
  }
  const sig=JSON.stringify(keys.sort()),group=signatures.get(sig)??[];group.push(t.profile);signatures.set(sig,group);
 }
 const format=map=>[...map.values()].map(r=>({key:r.key,legs:r.legs,profiles:[...r.profiles].sort(),ticketCount:r.profiles.size,legShare:legs?r.legs/legs:0})).sort((a,b)=>b.legs-a.legs||a.key.localeCompare(b.key));
 return {version:'v3-exposure-v1',tickets,legs,uniquePlayers:players.size,uniqueGames:games.size,uniqueMarkets:markets.size,players:format(players),games:format(games),markets:format(markets),identicalTicketGroups:[...signatures.values()].filter(g=>g.length>1).map(g=>g.sort()),scope:'descriptive overlap, not a correlation estimate or forecast'};
}
