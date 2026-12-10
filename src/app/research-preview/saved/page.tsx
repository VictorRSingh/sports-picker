import {SelectionTracker} from "@/components/research/SelectionTracker";
import {SavedPlayers} from "@/components/research/Bookmarks";
import {readFile,stat} from "node:fs/promises";
import {dirname,join} from "node:path";
import {objectMap,metricLabel} from "@/lib/researchPresentation";
export const dynamic="force-dynamic";
export default async function SavedPage(){
 let data:Record<string,unknown>={};
 try{
  const path=join(dirname(process.env.SPORTS_RESEARCH_PROJECTION!),"selection-review.json");
  if((await stat(path)).size>4*1024*1024)throw Error();
  const result=JSON.parse(await readFile(path,"utf8"));
  if(result.version===1&&Array.isArray(result.records)&&result.records.length<=500)data=result;
 }catch{}
 const records=Array.isArray(data.records)?data.records.map(objectMap):null;
 return <div className="space-y-4"><h1 className="text-2xl font-bold">Saved research workspace</h1><SavedPlayers/><SelectionTracker/><section className="dashboard-panel p-4 space-y-3"><h2 className="dashboard-heading">Persistent research records</h2><p className="text-xs theme-muted">Read-only database review, separate from browser bookmarks. Recorded by the host-side research command; no wagers. Observed outcomes are not sportsbook settlement.</p><p className="text-xs theme-muted">Last review: {String(data.generated_at??"Unavailable")}</p>{records===null?<p className="theme-muted text-sm">Review export unavailable.</p>:!records.length?<p className="theme-muted text-sm">No database research selections recorded.</p>:<div className="grid sm:grid-cols-2 gap-3">{records.map(r=>{const q=objectMap(r.quote),o=objectMap(r.outcome);return <article key={String(r.record_id)} className="rounded-lg border theme-border p-3 text-sm"><strong>{String(q.provider_name??"Unknown player")}</strong><p>{metricLabel(String(q.metric??""))} · {String(q.side??"")} {String(q.line??"")}</p><p className="text-xs theme-muted">{String(q.bookmaker??"")} · {String(q.american_price??"")} · {String(r.recorded_at??"")}</p><p className="mt-2 text-xs">Observed result: {String(o.state??"unknown").replaceAll("_"," ")}{o.observed_value!=null?" · "+String(o.observed_value):""}</p></article>})}</div>}</section></div>
}
