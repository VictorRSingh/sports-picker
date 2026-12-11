import {readCapture} from './ledger.mjs';
const x=await readCapture('bettor-lab/local-morning-runs','2026-12-08');
console.log(JSON.stringify(x.snapshot.candidates.filter(c=>c.homeTeam.includes('Memphis')&&c.seasonN>=15&&c.recentN===10&&['provisional','available'].includes(c.availability)).map(c=>({name:c.playerName,metric:c.metric,side:c.side,line:c.line,odds:c.odds,season:[c.seasonHits,c.seasonN],recent:[c.recentHits,c.recentN],score:.65*c.seasonHits/c.seasonN+.35*c.recentHits/c.recentN})).sort((a,b)=>b.score-a.score).slice(0,18)));
