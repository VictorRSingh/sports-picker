import {readCapture} from './ledger.mjs';
import {readFile} from 'node:fs/promises';
import {buildFreshSnapshot} from './fresh-source.mjs';
import {simulate} from './engine.mjs';
import {execFileSync} from 'node:child_process';
const day=process.argv[2];if(!/^\d{4}-\d{2}-\d{2}$/.test(day??''))throw Error('date required');
const c=await readCapture('bettor-lab/local-morning-runs',day);
const s=JSON.parse(await readFile('bettor-lab/local-workflow/'+day+'/source.json','utf8')).payload;
if(process.argv.includes('--prior-season')){
 const data=execFileSync('python3',['bettor-lab/strategy-history-check.py',day],{encoding:'utf8',maxBuffer:32*1024*1024,timeout:90000});
 const rows=JSON.parse(data);s.history=rows;
 console.log(JSON.stringify({historyRows:rows.length,priorSeasonRows:rows.filter(r=>r.priorSeason).length,scope:'read-only historical enrichment; no new official capture'}));
}
const snap=buildFreshSnapshot(s,c.snapshot.asOf,{cohort:'morning-v1',strategyVersion:'morning-strategies-v2',...(process.argv.includes('--main-lines')?{linePolicy:'reference-main-line-v1'}:{})});
snap.candidates=snap.candidates.filter(x=>Date.parse(x.startsAt)-Date.parse(snap.asOf)>=7200000);
if(process.argv.includes('--main-lines'))console.log(JSON.stringify({mainLines:snap.candidates.filter(x=>x.side==='over'&&['nba:1642264','nba:1630168','nba:1630170','nba:1629674','nba:1631200'].includes(x.playerId)).map(x=>[x.playerName,x.metric,x.line,x.evidence.mainLine.bookCount,x.evidence.mainLine.totalBooks])}));
console.log(JSON.stringify({archiveReplay:'ok',diagnostics:snap.diagnostics,old:c.run.tickets.map(t=>[t.profile,t.state]),shadow:simulate(snap).tickets.map(t=>({profile:t.profile,state:t.state,reason:t.reason,eligible:t.eligibleCount,legs:t.legs.length}))},null,2));
