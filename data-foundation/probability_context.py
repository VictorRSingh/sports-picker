"""Prespecified, offline workload and opponent ablation. No published predictions."""
import collections,datetime,hashlib,json,math,statistics
from probability_experiment import TASKS,MIN_N,distribution,valid_values,enough_opportunity
from research_evidence import eligible,number
from research_backtest import scores
from app_projection import ROOT,reader
from evidence_ledger import catalog,now
from propline_sync import save

MODEL="conditional-context-v2"
OUT=ROOT.parent/"probability-context-experiment.json"
KEYS=("over","equal","under")

def observation_workload(row,opp):
    return row["metrics"].get(opp) if opp else row.get("workload")

def estimate(past,metric,line,opponent,opp):
    usable=[r for r in eligible(past) if number(r["metrics"].get(metric)) and r["metrics"][metric]%1==0]
    values=[r["metrics"][metric] for r in usable]
    d=distribution(values,line)
    if d is None:return None
    base=d["experimental"]
    # Use only prior workloads, not target-game minutes or opportunities.
    last=[observation_workload(r,opp) for r in eligible(past)[-5:]]
    recent=[v for v in last if number(v) and v>=0]
    workload_matches=[]
    target=None
    if len(recent)>=3:
        target=statistics.median(recent)
        tolerance=max(1,0.25*target)
        workload_matches=[r["metrics"][metric] for r in usable if number(observation_workload(r,opp)) and abs(observation_workload(r,opp)-target)<=tolerance]
    opponent_matches=[r["metrics"][metric] for r in usable if opponent and r.get("opponent")==opponent]
    def shrink(v,prior,minimum):
        if len(v)<minimum:return prior
        n=len(v); c={"over":sum(x>line for x in v),"equal":sum(x==line for x in v),"under":sum(x<line for x in v)}
        # Twelve prior-equivalent observations; avoid small-sample overconfidence.
        return {k:(c[k]+12*prior[k])/(n+12) for k in KEYS}
    w=shrink(workload_matches,base,5)
    o=shrink(opponent_matches,base,3)
    combined={k:0.5*base[k]+0.25*w[k]+0.25*o[k] for k in KEYS}
    return {"baseline":d["baseline"],"blend":base,"workload":w,"opponent":o,"combined":combined,
            "n":len(values),"workload_matches":len(workload_matches),"opponent_matches":len(opponent_matches),"prior_workload_median":target}

def load(league):
    keys=sorted(set(TASKS[league])|{v for v in TASKS[league].values() if v})
    obj="jsonb_build_object("+",".join("'"+k+"',metrics->'"+k+"'" for k in keys)+")"
    return reader(f"""SELECT coalesce(json_agg(r ORDER BY game_date,game_id,player_id,team),'[]') FROM
    (SELECT season,game_date,game_id,player_id,team,opponent,participation,identity_status,workload,{obj} AS metrics
    FROM sports_research.{league.lower()}_games WHERE game_date<'2026-11-30') r""")

def retrospective(rows,metric,opp,cutoff):
    history=collections.defaultdict(list);days=collections.defaultdict(list)
    for r in rows:days[r["game_date"]].append(r)
    pairs={k:[] for k in ("baseline","blend","workload","opponent","combined","opponent_residual")}
    defense=collections.defaultdict(list)
    coverage=collections.Counter();games=set()
    for date,day in sorted(days.items()):
        seen=collections.Counter((r["season"],r["player_id"],r["team"]) for r in day)
        pending=[]; residuals=collections.defaultdict(list)
        for r in day:
            key=(r["season"],r["player_id"],r["team"])
            if seen[key]!=1 or not eligible([r]):continue
            v=r["metrics"].get(metric)
            if not number(v) or v%1:continue
            past=history[key]
            values=valid_values(past,metric)
            eligible_prior=len(values)>=MIN_N and enough_opportunity(past,opp)
            opponent=r.get("opponent")
            dkey=(r["season"],opponent)
            if eligible_prior and opponent:
                # Residual relative to the player's prior average, not the current outcome
                # when constructing the prediction. Each completed opponent-game gets one vote.
                center=statistics.mean(values)
                spread=max(1,statistics.stdev(values))
                residuals[(dkey,r["game_id"])].append(max(-3,min(3,(v-center)/spread)))
            if date>=cutoff:
                values=valid_values(past,metric)
                if len(values)>=MIN_N and enough_opportunity(past,opp):
                    line=math.floor(statistics.median(values))+.5
                    d=estimate(past,metric,line,r.get("opponent"),opp)
                    y=int(v>line)
                    for name in pairs:
                        if name!="opponent_residual":pairs[name].append((d[name]["over"],y))
                    previous=defense[dkey][-10:] if opponent else []
                    adjustment=0
                    if len(previous)>=5:
                        # Conservative fixed log-odds shift, shrunk by sample size.
                        adjustment=0.25*sum(previous)/(len(previous)+10)
                        coverage["opponent_residual"]+=1
                    b=d["blend"]["over"]
                    adjusted=1/(1+math.exp(-(math.log(b/(1-b))+adjustment)))
                    pairs["opponent_residual"].append((adjusted,y))
                    coverage["workload"]+=d["workload_matches"]>=5
                    coverage["opponent"]+=d["opponent_matches"]>=3
                    games.add(r["game_id"])
            pending.append((key,r))
        for key,r in pending:history[key].append(r)
        # Publish residuals only after scoring every row on this calendar date.
        for (dkey,gid),vals in sorted(residuals.items()):
            defense[dkey].append(statistics.mean(vals))
    return {"scores":{k:scores(v) for k,v in pairs.items()},"context_coverage":dict(coverage),"games":len(games)}

def main():
    before=catalog();results={}
    for league,tasks in TASKS.items():
        rows=load(league)
        cutoff="2026-10-01" if league=="NBA" else "2025-09-01"
        results[league]={}
        for m,o in tasks.items():
            r=retrospective(rows,m,o,cutoff);results[league][m]=r
            print(league,m,"n",r["scores"]["blend"]["n"],"Brier",{k:round(v["brier"],5) if v["brier"] is not None else None for k,v in r["scores"].items()},"coverage",r["context_coverage"],flush=True)
    if before!=catalog():raise ValueError("source catalog changed")
    save(OUT,{"version":1,"model":MODEL,"generated_at":now().isoformat(),"evaluation":"reused retrospective synthetic thresholds, not an independent holdout","prediction_display_allowed":False,"results":results})
if __name__=="__main__":main()
