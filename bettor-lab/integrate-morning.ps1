$ErrorActionPreference='Stop'
Set-Location 'E:\Coding apps\sports-picker'
function Edit-Exact($rel,$old,$new){
 $p=Join-Path (Get-Location) $rel
 $s=[IO.File]::ReadAllText($p)
 if(!$s.Contains($old)){throw "Missing anchor: $rel :: $old"}
 [IO.File]::WriteAllText($p,$s.Replace($old,$new))
}
Edit-Exact 'bettor-lab/fresh-source.mjs' 'export function buildFreshSnapshot(source,asOf){' 'export function buildFreshSnapshot(source,asOf,{cohort="strict"}={}){ 
 if(!["strict","morning-v1"].includes(cohort))throw Error("unsupported cohort");'
Edit-Exact 'bettor-lab/fresh-source.mjs' 'const confirmed=p.status' 'const confirmed=p.status'
Edit-Exact 'bettor-lab/fresh-source.mjs' '  const available=confirmed&&positive;' '  const available=confirmed&&positive;
  const blocked=injury.some(r=>!["Available"].includes(r.official_status)||["out","day_to_day","doubtful","questionable"].includes(r.status_code));
  const expected=["expected","confirmed"].includes(p.status)&&["expected","confirmed"].includes(t.status)&&Number.isFinite(time(p.since))&&time(p.since)<=now&&now-time(p.since)<=86400000&&Number.isFinite(time(t.updated_at))&&time(t.updated_at)<=now&&now-time(t.updated_at)<=86400000;
  const provisional=cohort==="morning-v1"&&expected&&!blocked&&!available;'
Edit-Exact 'bettor-lab/fresh-source.mjs' "availability:available?'available':'unavailable'" "availability:available?'available':provisional?'provisional':'unavailable'"
Edit-Exact 'bettor-lab/fresh-source.mjs' 'confirmedLineup:confirmed,explicitAvailability:positive,' 'confirmedLineup:confirmed,explicitAvailability:positive,expectedLineup:expected,injuryConflict:blocked,injuryEvidence:injury.length?"reported":"not-listed-unknown",'
Edit-Exact 'bettor-lab/fresh-source.mjs' 'return {asOf,sourceId,candidates,diagnostics};' 'return {asOf,sourceId,candidates,diagnostics,...(cohort==="morning-v1"?{cohort}:{})};'
Edit-Exact 'bettor-lab/engine.mjs' 'function validate(c, now) {' 'function validate(c, now, cohort) {'
Edit-Exact 'bettor-lab/engine.mjs' "if(c.identityVerified!==true||c.availability!=='available')" "if(c.identityVerified!==true||(c.availability!=='available'&&!(cohort==='morning-v1'&&c.availability==='provisional'&&c.evidence?.expectedLineup===true&&c.evidence?.injuryConflict===false)))"
Edit-Exact 'bettor-lab/engine.mjs' 'if(!unit(c.minutesStability)||!unit(c.matchupScore))' 'if(!unit(c.minutesStability)||(!unit(c.matchupScore)&&!(cohort==="morning-v1"&&c.matchupScore===null)))'
Edit-Exact 'bettor-lab/engine.mjs' 'function rank(p,c,seed){' 'function rank(p,c,seed,cohort){'
Edit-Exact 'bettor-lab/engine.mjs' ' const score=p.weights[0]*historical+p.weights[1]*c.minutesStability+p.weights[2]*c.matchupScore;' ' if(cohort==="morning-v1"&&p.id==="matchup"&&!unit(c.matchupScore))return null;
 const score=cohort==="morning-v1"&&c.matchupScore===null?(p.weights[0]*historical+p.weights[1]*c.minutesStability)/(p.weights[0]+p.weights[1]):p.weights[0]*historical+p.weights[1]*c.minutesStability+p.weights[2]*c.matchupScore;'
Edit-Exact 'bettor-lab/engine.mjs' ' const seen=new Set(), eligible=[], excluded=[];' ' const cohort=snapshot.cohort??"strict";
 if(!["strict","morning-v1"].includes(cohort))throw Error("unsupported cohort");
 const seen=new Set(), eligible=[], excluded=[];'
Edit-Exact 'bettor-lab/engine.mjs' 'validate(c,now)' 'validate(c,now,cohort)'
Edit-Exact 'bettor-lab/engine.mjs' 'rank(p,c,seed)' 'rank(p,c,seed,cohort)'
Edit-Exact 'bettor-lab/engine.mjs' "return {version:VERSION,mode:'simulation-only',asOf:" "return {version:VERSION,mode:'simulation-only',...(cohort==='morning-v1'?{cohort}:{}),asOf:"
Edit-Exact 'bettor-lab/cli.mjs' " if(action==='preview-fresh'){" " if(action==='preview-morning'){ 
  const snapshot=buildFreshSnapshot(await read(arg||'.cache/desktop-research/bettor-source.json'),new Date().toISOString(),{cohort:'morning-v1'});
  const run=simulate(snapshot);
  print({mode:run.mode,cohort:run.cohort,eligible:run.eligibleCount,diagnostics:snapshot.diagnostics,profileStates:run.tickets.map(t=>({profile:t.profile,state:t.state})),recorded:false});
 }else if(action==='preview-fresh'){"
Edit-Exact 'bettor-lab/cli.mjs' 'preview-fresh [CAPTURE.json] | capture' 'preview-fresh [CAPTURE.json] | preview-morning [CAPTURE.json] | capture'
