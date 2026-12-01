"""SP.5F–G offline conditional outcome experiment. Not a live forecasting service."""
import collections,datetime,hashlib,json,math,statistics
from pathlib import Path
from coverage_audit import query
from research_evidence import number
CACHE=Path(__file__).resolve().parent/"cache"
# Fixed experiment specification, not observed sportsbook markets.
TASKS={"NBA":[("pts",15,None),("reb",5,None),("ast",4,None)],
       "NFL":[("receiving_yards",40,"targets"),("rushing_yards",40,"carries"),("passing_yards",200,"attempts")]}
SPLITS={"NBA":("2026-01-01","2026-10-01","2026-11-30"),
        "NFL":("2023-09-01","2025-09-01","2026-11-30")}
MODELS=("expanding","recent10","blend")
def smooth(outcomes):
    return (sum(outcomes)+1)/(len(outcomes)+2)
def predictions(values):
    full=smooth(values);recent=smooth(values[-10:])
    return {"expanding":full,"recent10":recent,"blend":(full+recent)/2}
def partition(date,split):
    a,b,c=split
    return "warmup" if date<a else "calibration" if date<b else "holdout" if date<c else "outside"
def events(rows,metric,line,opportunity,split):
    history=collections.defaultdict(list)
    counts=collections.Counter()
    out=[]
    # Entire calendar date is processed before any outcomes are added to history.
    bydate=collections.defaultdict(list)
    for r in rows:bydate[r["game_date"]].append(r)
    for date,day in sorted(bydate.items()):
        pending=[]
        for r in day:
            part=partition(date,split)
            if part=="outside":continue
            if r["participation"]!="observed":
                counts["excluded_participation"]+=1;continue
            if r["identity_status"] in ("unresolved","name_conflict"):
                counts["excluded_identity"]+=1;continue
            value=r["metrics"].get(metric)
            if not number(value):
                counts["missing_metric"]+=1;continue
            key=(r["player_id"],r["team"])
            prior=history[key]
            y=int(value>=line)
            if part!="warmup":
                counts[part+"_observed"]+=1
                if len(prior)<5:counts[part+"_insufficient_history"]+=1
                elif opportunity and sum(number(o) and o>=1 for _,o in prior[-5:])<3:
                    counts[part+"_insufficient_prior_opportunities"]+=1
                else:
                    out.append({"date":date,"game_id":r["game_id"],"player_id":r["player_id"],"partition":part,"outcome":y,"predictions":predictions([v for v,_ in prior])})
                    counts[part+"_evaluated"]+=1
            pending.append((key,y,r["metrics"].get(opportunity) if opportunity else None))
        for key,y,o in pending:history[key].append((y,o))
    return out,dict(counts)
def bin_index(p):
    return min(9,int(p*10))
def calibrator(records,model):
    # Fixed ten bins and 20 pseudo-observations centered on bin midpoint.
    buckets=collections.defaultdict(list)
    for r in records:buckets[bin_index(r["predictions"][model])].append(r["outcome"])
    return [(sum(buckets[i])+20*((i+.5)/10))/(len(buckets[i])+20) for i in range(10)]
def scores(pairs):
    n=len(pairs)
    if not n:return {"n":0,"brier":None,"log_loss":None,"ece":None,"bins":[]}
    bins=collections.defaultdict(list)
    for p,y in pairs:bins[bin_index(p)].append((p,y))
    reliability=[{"bin":i,"n":len(v),"mean_prediction":statistics.mean(p for p,y in v),"observed_fraction":statistics.mean(y for p,y in v)} for i,v in sorted(bins.items())]
    return {"n":n,"brier":statistics.mean((p-y)**2 for p,y in pairs),
            "log_loss":-statistics.mean(y*math.log(max(1e-12,p))+(1-y)*math.log(max(1e-12,1-p)) for p,y in pairs),
            "ece":sum(b["n"]*abs(b["mean_prediction"]-b["observed_fraction"]) for b in reliability)/n,
            "bins":reliability}
def evaluate(rows,metric,line,opportunity,split):
    data,counts=events(rows,metric,line,opportunity,split)
    cal=[r for r in data if r["partition"]=="calibration"]
    test=[r for r in data if r["partition"]=="holdout"]
    if not cal or not test:raise ValueError("insufficient chronological partitions")
    # Calibration constant trained only on calibration outcomes, no holdout fitting.
    constant=smooth([r["outcome"] for r in cal])
    result={"metric":metric,"threshold":line,"operator":"at_least","prior_opportunity_metric":opportunity,"counts":counts,
            "calibration_n":len(cal),"holdout_n":len(test),"holdout_games":len({r["game_id"] for r in test}),"holdout_dates":len({r["date"] for r in test}),
            "calibration_constant":scores([(constant,r["outcome"]) for r in test]),"models":{}}
    for model in MODELS:
        mapping=calibrator(cal,model)
        result["models"][model]={"raw":scores([(r["predictions"][model],r["outcome"]) for r in test]),
           "calibrated":scores([(mapping[bin_index(r["predictions"][model])],r["outcome"]) for r in test]),"calibration_map":mapping}
    return result
def load(league):
    # Fixed league names; one bounded read-only query per league. No current injury or market data.
    keys=sorted({k for metric,_,opp in TASKS[league] for k in (metric,opp) if k})
    obj="jsonb_build_object("+",".join("'"+k+"',metrics->'"+k+"'" for k in keys)+")"
    return query(f"""SELECT coalesce(json_agg(r ORDER BY game_date,game_id,player_id,team),'[]') FROM
    (SELECT game_date,game_id,player_id,team,participation,identity_status,{obj} AS metrics FROM sports_research.{league.lower()}_games WHERE game_date<'2026-11-30') r""")
def run():
    result={"created_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"experiment":"fixed-threshold-conditional-v1",
            "scope":"retrospective outcomes conditional on observed participation; not market probabilities, not deployment approval",
            "leagues":{},"limitations":["Revised source snapshots and current identity mapping are not point-in-time archives","No odds, injury forecasts, DNP or void outcomes","Repeated players and games are dependent; metrics are descriptive, no independent-sample significance claims","No holdout-based model selection or tuning; future independent test needed"]}
    for league,tasks in TASKS.items():
        rows=load(league)
        digest=hashlib.sha256(json.dumps(rows,sort_keys=True,separators=(",",":")).encode()).hexdigest()
        result["leagues"][league]={"input_sha256":digest,"input_rows":len(rows),"split_dates":SPLITS[league],
            "tasks":[evaluate(rows,m,l,o,SPLITS[league]) for m,l,o in tasks]}
    return result
if __name__=="__main__":
    result=run();p=CACHE/"research-backtest-v1.json";tmp=p.with_suffix(".tmp");tmp.write_text(json.dumps(result,indent=2,allow_nan=False));tmp.replace(p)
    for league,details in result["leagues"].items():
        for task in details["tasks"]:
            print(league,task["metric"],"cal",task["calibration_n"],"test",task["holdout_n"],"constant",round(task["calibration_constant"]["brier"],4),"raw/calibrated",[(m,round(s["raw"]["brier"],4),round(s["calibrated"]["brier"],4),round(s["calibrated"]["ece"],4)) for m,s in task["models"].items()],flush=True)
