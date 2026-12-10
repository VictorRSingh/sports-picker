"""Rolling-origin descriptive workload evaluation, not a V2 backtest.
Historical status is retrospective. No deployment, odds, tickets or score changes.
"""
import argparse,collections,datetime as dt,importlib.util,json,math,re,statistics
from pathlib import Path
def load(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+".py"))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
lineup=load("v3-lineup-workload")
METRICS=("minutes","pts","reb","ast","fg3m","fga","fta")
STATES=("all_regular_teammates_played","one_injury_absence","multiple_injury_absences")
MIN_BASE=10
MIN_CONTEXT=10
RECENT=20
WINDOW=60
SHRINK=20
MAX_LAG_DAYS=14
def label(context):
    state=context.get("state");role=context.get("subjectRole")
    return (state,role) if state in STATES and role in ("starter","bench") else None
def values(row,metric):
    v=row.get("workload") if metric=="minutes" else row.get("metrics",{}).get(metric)
    return v if lineup.impact.valid(v) else None
def predict(train,metric,key,field):
    observations=[(r,values(r,metric)) for r in train]
    observations=[(r,v) for r,v in observations if v is not None]
    if len(observations)<MIN_BASE:return None
    baseline=statistics.mean(v for _,v in observations[-RECENT:])
    window=observations[-WINDOW:]
    if key is None:return baseline,baseline,False,0
    matched=[v for r,v in window if r[field]==key]
    rest=[v for r,v in window if r[field] is not None and r[field]!=key]
    # Fixed shrinkage of the matched-vs-known-history contrast; no tuning on holdout.
    if len(matched)<MIN_CONTEXT or len(rest)<MIN_CONTEXT:return baseline,baseline,False,len(matched)
    known=matched+rest
    delta=(statistics.mean(matched)-statistics.mean(known))*len(matched)/(len(matched)+SHRINK)
    return baseline,max(0,baseline+delta),True,len(matched)
def walk(records,holdout,cutoff):
    start=dt.date.fromisoformat(holdout);end=dt.date.fromisoformat(cutoff)
    if start>=end:raise ValueError("invalid holdout")
    dates=collections.defaultdict(list);seen=set()
    for r in records:
        day=dt.date.fromisoformat(r["game_date"])
        if day>=end:raise ValueError("future observation")
        gid=r["game_id"]
        if gid in seen:raise ValueError("duplicate game")
        seen.add(gid);dates[day].append(r)
    train=[];output=[];prior_context=None;prior_day=None
    for day,batch in sorted(dates.items()):
        # Multiple subject games on one date are ambiguous; fail closed.
        if len(batch)!=1:raise ValueError("ambiguous same-day history")
        raw=batch[0];lag=prior_context if prior_day is not None and (day-prior_day).days<=MAX_LAG_DAYS else None
        r=dict(raw,laggedContext=lag,currentContext=label(raw["context"]))
        if day>=start:
            for metric in METRICS:
                actual=values(r,metric)
                if actual is None:continue
                for variant,field in (("lagged_context","laggedContext"),("retrospective_oracle","currentContext")):
                    prediction=predict(train,metric,r[field],field)
                    if prediction is None:continue
                    base,estimate,active,n=prediction
                    output.append({"day":day.isoformat(),"metric":metric,"variant":variant,"actual":actual,"baseline":base,"estimate":estimate,"active":active,"matchedTrainingN":n,"lastTrainingDay":train[-1]["game_date"],"context":r[field]})
        train.append(r)
        prior_context=r["currentContext"];prior_day=day
    return output
def score(rows):
    n=len(rows)
    if not n:return {"n":0,"baselineMAE":None,"variantMAE":None,"baselineRMSE":None,"variantRMSE":None,"maeChange":None}
    b=[r["baseline"]-r["actual"] for r in rows];v=[r["estimate"]-r["actual"] for r in rows]
    bm=statistics.mean(map(abs,b));vm=statistics.mean(map(abs,v))
    return {"n":n,"baselineMAE":bm,"variantMAE":vm,"baselineRMSE":math.sqrt(statistics.mean(x*x for x in b)),"variantRMSE":math.sqrt(statistics.mean(x*x for x in v)),"maeChange":vm-bm}
def summarize(rows):
    groups=collections.defaultdict(list)
    for r in rows:groups[(r["variant"],r["metric"])].append(r)
    return {variant+":"+metric:{"all":score(items),"activated":score([r for r in items if r["active"]]),"fallbackCount":sum(not r["active"] for r in items)} for (variant,metric),items in sorted(groups.items())}
def main():
    p=argparse.ArgumentParser();p.add_argument("root",type=Path);p.add_argument("previous",type=Path);p.add_argument("output",type=Path);a=p.parse_args()
    from pyarrow import parquet
    from app_projection import reader
    from matchup_evidence import get_history
    load("v3-status-inspect").inspect(a.root)
    prev=json.loads(a.previous.read_text());cutoff=prev["summary"]["day"]
    season=int(cutoff[:4])+(int(cutoff[5:7])>=7)
    if season!=2027:raise ValueError("unsupported season")
    holdout="2026-10-01"
    subjects={(r["playerId"],r["team"]) for r in prev["results"]}
    if len(subjects)>500 or any(not re.fullmatch(r"nba:[1-9]\d*",pid) or not re.fullmatch(r"[A-Z]{2,3}",team) for pid,team in subjects):raise ValueError("invalid identities")
    mapping={pid:pid[4:] for pid,team in subjects}
    history=collections.defaultdict(list)
    for s in (season-1,season):
        def rows(d):return parquet.read_table(a.root/f"{d}-{s}.parquet").to_pylist()
        data=lineup.build_lineups(rows("games"),rows("team_seasons"),rows("player_game_status"),s,cutoff)
        for r in get_history("NBA",s,cutoff,mapping,reader=reader):
            key=("nba:"+r["player_id"],r["team"])
            if key not in subjects or r.get("participation")!="observed" or r.get("identity_status") in (None,"unresolved","name_conflict") or not lineup.impact.valid(r.get("workload")) or r["workload"]<=0:continue
            history[key].append(dict(r,context=lineup.context(r,data)))
    results=[]
    for (pid,team),records in sorted(history.items()):
        results.extend(dict(r,playerId=pid,team=team) for r in walk(records,holdout,cutoff))
    summary={"cutoff":cutoff,"holdoutStart":holdout,"subjects":len(subjects),"evaluatedSubjects":len({(r["playerId"],r["team"]) for r in results}),"pairedMetricEvaluations":len(results),"parameters":{"recent":RECENT,"window":WINDOW,"minBaseline":MIN_BASE,"minContext":MIN_CONTEXT,"shrinkage":SHRINK,"maxLagDays":MAX_LAG_DAYS},"scores":summarize(results),"scoreAdjustments":0,"scope":"rolling-origin historical diagnostic, not V2 engine; subjects selected retrospectively; played games only; status data may be revised; lagged proxy is not verified pregame evidence; current-game oracle is unavailable pregame; no predictive deployment or ticket generation"}
    with a.output.open("x") as f:json.dump({"summary":summary,"results":results},f,allow_nan=False)
    print(json.dumps(summary,indent=2))
if __name__=="__main__":main()
