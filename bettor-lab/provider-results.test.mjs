import test from 'node:test';
import assert from 'node:assert/strict';
import {providerRequest,providerObservations} from './provider-results.mjs';
const startsAt='2026-12-09T00:00:00Z',asOf='2026-12-08T12:30:00Z',observedAt='2026-12-09T04:00:00Z';
const leg={league:'NBA',eventId:'123',playerId:'nba:7',metric:'points',startsAt,homeTeam:'Toronto Raptors',awayTeam:'Boston Celtics',teamTricode:'TOR',identityVerified:true};
const run={mode:'simulation-only',cohort:'morning-v1',asOf,tickets:[{legs:[leg]},{legs:[leg]}]};
const result=()=>({version:1,source:'PropLine API',observedAt,events:[{eventId:'123',status:'final',startsAt,homeTeam:leg.homeTeam,awayTeam:leg.awayTeam,homeTricode:'TOR',awayTricode:'BOS',sourceSha256:'a'.repeat(64),players:[{playerId:'nba:7',team:'TOR',minutes:30,metrics:{points:21}}]}]});
test('deduplication and provider-final result scope',()=>{
 assert.equal(providerRequest(run).events.length,1);
 const r=providerObservations(run,result(),{now:observedAt});
 assert.equal(r.observations.length,1);assert.equal(r.observations[0].value,21);assert.equal(r.observations[0].actualStartVerified,false);
});
test('strict cohort and late capture rejected',()=>{
 assert.throws(()=>providerRequest({...run,cohort:'strict'}),/morning/);
 assert.throws(()=>providerRequest({...run,asOf:'2026-12-08T23:00:00Z'}),/frozen/);
});
test('DNP, mismatched teams, nonfinal and conflicting identities stay unresolved',()=>{
 for(const change of [r=>r.events[0].players[0].minutes=0,r=>r.events[0].homeTeam='wrong',r=>r.events[0].status='live',r=>r.events.push(r.events[0])]){
 const r=result();change(r);assert.equal(providerObservations(run,r,{now:observedAt}).observations.length,0);
 }
 assert.throws(()=>providerObservations(run,result(),{now:asOf}),/invalid provider/);
});
