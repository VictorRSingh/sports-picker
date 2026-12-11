$ErrorActionPreference='Stop'
Set-Location 'E:\Coding apps\sports-picker'
function Edit-Exact($rel,$old,$new){
 $p=Join-Path (Get-Location) $rel
 $s=[IO.File]::ReadAllText($p)
 if(!$s.Contains($old)){throw "Missing anchor: $rel :: $old"}
 [IO.File]::WriteAllText($p,$s.Replace($old,$new))
}
Edit-Exact 'bettor-lab/data-adapter.mjs' "import {createHash} from 'node:crypto';" "import {createHash} from 'node:crypto';`nimport {makeHistoryReader} from './history-evidence.mjs';"
Edit-Exact 'bettor-lab/data-adapter.mjs' 'sourceId, rawResearch, rawOdds}' 'sourceId, rawResearch, rawOdds, history}'
Edit-Exact 'bettor-lab/data-adapter.mjs' '  const events = new Map(' '  const historyReader=makeHistoryReader({history,rawResearch,research,asOf});
  diagnostics.sources.history={state:historyReader.state,timestamp:historyReader.timestamp??null,reason:historyReader.reason??null};
  diagnostics.historyMatched=0;
  diagnostics.workloadMatched=0;
  const events = new Map('
Edit-Exact 'bettor-lab/data-adapter.mjs' '    const recentN = seen.length, recentHits = seen.filter(o => q.side' '    const historical=historyReader.get(event,roster[0],q.metric,Number(q.line),q.side);
    if(historical)diagnostics.historyMatched++;
    if(historical?.minutesStability!==null&&historical?.minutesStability!==undefined)diagnostics.workloadMatched++;
    const recentN = seen.length, recentHits = seen.filter(o => q.side'
Edit-Exact 'bettor-lab/data-adapter.mjs' '    const seasonN = perf?.season?.n;
    // The projections contain descriptive counts, not per-line season threshold counts.
    const seasonHits = null;' '    const seasonN = historical?.seasonN??perf?.season?.n;
    const seasonHits = historical?.seasonHits??null;'
Edit-Exact 'bettor-lab/data-adapter.mjs' '    const evidenceAt = context.generated_at;' '    const evidenceAt = historical&&timestamp(historyReader.timestamp)>timestamp(context.generated_at)?historyReader.timestamp:context.generated_at;'
Edit-Exact 'bettor-lab/data-adapter.mjs' '      recentN, recentHits, minutesStability:null, matchupScore:null,' '      recentN:historical?.recentN??recentN, recentHits:historical?.recentHits??recentHits, minutesStability:historical?.minutesStability??null, matchupScore:null,'
Edit-Exact 'bettor-lab/data-adapter.mjs' "      evidence:{historyCutoffExclusive:cutoff, seasonThresholdCounts:'unavailable in projections', availability, recentObservations:recentN}" '      evidence:{historyCutoffExclusive:cutoff, seasonThresholdCounts:historical?"exact saved game rows":"unavailable in projections", availability, recentObservations:historical?.recentN??recentN,historyDigest:historical?historyReader.digest:null,minutesSummary:historical?.minutesSummary??null,opponentHistory:historical?.opponentHistory??null,lastObserved:historical?.lastObserved??null}'
Edit-Exact 'bettor-lab/data-adapter.mjs' '    if (!Number.isInteger(seasonN) || recentN < 10)' '    if (!Number.isInteger(seasonHits) || !Number.isInteger(seasonN) || candidate.recentN < 10)'
Edit-Exact 'bettor-lab/data-adapter.mjs' 'availability and normalized workload/matchup evidence unavailable' 'availability and normalized matchup evidence unavailable'
Edit-Exact 'bettor-lab/cli.mjs' " return buildSnapshot({research:JSON.parse(rawResearch),odds:JSON.parse(rawOdds),context:JSON.parse(rawContext),rawResearch,rawOdds,asOf,sourceId});" " let history;try{history=await read(join(root,'bettor-history.json'));}catch(e){if(e.code!=='ENOENT')throw e;} `n return buildSnapshot({research:JSON.parse(rawResearch),odds:JSON.parse(rawOdds),context:JSON.parse(rawContext),rawResearch,rawOdds,asOf,sourceId,history});"
Edit-Exact 'bettor-lab/cli.mjs' 'joined:snapshot.diagnostics.joins,diagnostics:' 'joined:snapshot.diagnostics.joins,historyMatched:snapshot.diagnostics.historyMatched??0,workloadMatched:snapshot.diagnostics.workloadMatched??0,exclusionCounts:Object.fromEntries([...new Set(run.excluded.map(x=>x.reason))].map(r=>[r,run.excluded.filter(x=>x.reason===r).length])),diagnostics:'
