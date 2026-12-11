$ErrorActionPreference='Stop'
Set-Location 'E:\Coding apps\sports-picker'
$p=Join-Path (Get-Location) 'bettor-lab/retrospective.mjs'
$s=[IO.File]::ReadAllText($p)
function Replace-Exact($old,$new){if(!$script:s.Contains($old)){throw "Missing anchor: $old"};$script:s=$script:s.Replace($old,$new)}
Replace-Exact 'export function replay(input){' 'export function replay(input,{detailed=false}={}){'
Replace-Exact "if(chosen.length<p.legs)return {profile:p.id,state:'abstained',legs:0,correct:0,unresolved:0};" @'
if(chosen.length<p.legs){
    const reason=p.id==='value'?'Historical prices and accepted calibration unavailable':!games.size?'No recorded games for this date':!slate.length?'No unambiguous recorded game identities':!candidates.length?'No candidate with sufficient prior same-team history':p.id==='matchup'&&!ranked.length?'Insufficient opponent-specific history or score below cutoff':p.id==='role-player'&&!ranked.length?'No qualifying historical minutes-role proxy':!ranked.length?'No candidates passed profile filters':'Insufficient qualifying distinct games';
    return {profile:p.id,state:'abstained',legs:0,correct:0,unresolved:0,...(detailed?{reason,rankedCount:ranked.length,distinctGames:new Set(ranked.map(x=>x.c.gameId)).size,selections:[]}: {})};
   }
'@
Replace-Exact "return {profile:p.id,state:unresolved?'unresolved':correct===chosen.length?'correct':'incorrect',legs:chosen.length,correct,unresolved};" @'
const selections=detailed?chosen.map(c=>{
    const prior=history.get(c.playerId).filter(r=>r.team===c.team),recent=prior.slice(-10),season=prior.filter(r=>stat(r,c.metric));
    const opponent=slate.find(g=>g.id===c.gameId).teams.find(t=>t!==c.team),vs=season.filter(r=>r.opponent===opponent);
    const actual=outcomes.get(resultKey(c.gameId,c.playerId)),observed=actual&&actual.team===c.team&&valid(actual)&&stat(actual,c.metric)?actual.metrics[c.metric]:null;
    return {...c,opponent,seasonN:season.length,recentN:recent.length,opponentN:vs.length,meanMinutes:recent.reduce((s,r)=>s+r.workload,0)/recent.length,score:score(p,c,day),scoreKind:p.id==='control'?'deterministic random rank':p.id==='frequency-baseline'?'historical frequency blend':'heuristic research score',weights:p.weights??null,minimumScore:p.floor??null,observed,result:observed===null?'unresolved':hit(observed,c.line,c.side)?'correct':'incorrect',outcomeReason:observed===null?'Missing, conflicting, or nonparticipating outcome row':null};
   }):undefined;
   return {profile:p.id,state:unresolved?'unresolved':correct===chosen.length?'correct':'incorrect',legs:chosen.length,correct,unresolved,...(detailed?{reason:'Profile filters met; distinct games selected by frozen rank and tie-break',rankedCount:ranked.length,distinctGames:new Set(ranked.map(x=>x.c.gameId)).size,selections}: {})};
'@
[IO.File]::WriteAllText($p,$s)
node --test bettor-lab/retrospective.test.mjs
