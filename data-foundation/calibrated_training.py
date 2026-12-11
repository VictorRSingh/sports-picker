"""CP1–CP4: offline chronological player-stat calibration. No network, picks or public writes."""
import collections,datetime,hashlib,json,math,statistics
from pathlib import Path
from coverage_audit import query
from research_backtest import scores,calibrator,bin_index
from evidence_ledger import catalog
from propline_sync import save

CACHE=Path(__file__).resolve().parent/"cache"
MODEL="chronological-logistic-v1"
TASKS={"NBA":{"pts":None,"reb":None,"ast":None,"fg3m":None,"stl":None,"blk":None},
       "NFL":{"passing_yards":"attempts","rushing_yards":"carries","receiving_yards":"targets","receptions":"targets"}}
# Frozen historical split; previously explored data, not a new independent prospective test.
SPLITS={"NBA":("2022-10-01","2025-10-01","2026-10-01","2026-12-06"),
        "NFL":("2022-09-01","2024-09-01","2025-09-01","2026-12-06")}
FEATURES=("baseline_logit","recent_fraction","mean_relative_to_line","recent_mean_relative_to_line","spread","recent_workload","workload_change","opponent_residual","opponent_known","rest_days","history_size")
MIN_HISTORY=10
def number(v):return type(v) in (int,float) and math.isfinite(v)
def mean(v):return statistics.fmean(v) if v else 0.
def sigmoid(x):return 1/(1+math.exp(-max(-35,min(35,x))))
def logit(p):return math.log(p/(1-p))
def eligible(r):return r["participation"]=="observed" and r["identity_status"] not in ("unresolved","name_conflict")
def load(league,as_of="2026-12-06"):
    as_of=datetime.date.fromisoformat(as_of).isoformat()
    keys=sorted(set(TASKS[league])|{v for v in TASKS[league].values() if v})
    obj="jsonb_build_object("+",".join("'"+k+"',metrics->'"+k+"'" for k in keys)+")"
    if league=="NBA":
        # Older frozen LUMA snapshots use the same source person IDs, but unresolved
        # identities are still excluded. Current view owns 2026–27 and PropLine boundary.
        older=" UNION ALL ".join("SELECT season,game_id,game_date,player_id,team,opponent,metrics FROM nba_luma_"+str(y)+".player_game" for y in range(2022,2026))
        base=f"""SELECT g.season,g.game_id,g.game_date,g.player_id,g.team,g.opponent,
          CASE WHEN (g.metrics->>'min')::numeric>0 THEN 'observed' ELSE 'unknown' END AS participation,
          coalesce(i.identity_status,'unresolved') AS identity_status,(g.metrics->>'min')::numeric AS workload,g.metrics
          FROM ({older}) g LEFT JOIN sports_research.nba_identity i USING(player_id)
          UNION ALL SELECT season,game_id,game_date,player_id,team,opponent,participation,identity_status,workload,metrics FROM sports_research.nba_games"""
    elif league=="NFL":
        base="SELECT season,game_id,game_date,player_id,team,opponent,participation,identity_status,workload,metrics FROM sports_research.nfl_games"
    else:raise ValueError("unsupported league")
    return query(f"""SELECT coalesce(json_agg(r ORDER BY game_date,game_id,player_id,team),'[]') FROM
      (SELECT season,game_id,game_date,player_id,team,opponent,participation,identity_status,workload,{obj} AS metrics
       FROM ({base}) u WHERE game_date<'{as_of}') r""")
def partition(day,split):
    a,b,c,d=split
    return "warmup" if day<a else "train" if day<b else "calibration" if day<c else "holdout" if day<d else "outside"
def make_examples(rows,metric,opportunity,split):
    history=collections.defaultdict(lambda:collections.deque(maxlen=82))
    defense=collections.defaultdict(lambda:collections.deque(maxlen=10))
    days=collections.defaultdict(list);counts=collections.Counter();out=[]
    for r in rows:days[r["game_date"]].append(r)
    for day,group in sorted(days.items()):
        part=partition(day,split)
        if part=="outside":continue
        pending=[];residuals=collections.defaultdict(list)
        duplicates=collections.Counter((r["season"],r["player_id"]) for r in group)
        for r in group:
            if duplicates[(r["season"],r["player_id"])]!=1:counts["duplicate_day"]+=1;continue
            if not eligible(r):counts["identity_or_participation"]+=1;continue
            target=r.get("forecast_target") is True
            v=None if target else r["metrics"].get(metric)
            if not target and (not number(v) or v<0 or v%1):counts["missing_metric"]+=1;continue
            key=(r["season"],r["player_id"],r["team"])
            prior=list(history[key]);opp=r.get("opponent");dkey=(r["season"],opp)
            workload=r["metrics"].get(opportunity) if opportunity else r.get("workload")
            if not target:pending.append((key,(day,v,workload)))
            if len(prior)<MIN_HISTORY:
                counts[part+"_insufficient_history"]+=1;continue
            vals=[x[1] for x in prior];recent=vals[-5:]
            if opportunity and sum(number(x[2]) and x[2]>=1 for x in prior[-5:])<3:
                counts[part+"_insufficient_opportunity"]+=1;continue
            spread=max(1,statistics.pstdev(vals))
            if opp and not target:residuals[(dkey,r["game_id"])].append(max(-3,min(3,(v-mean(vals))/spread)))
            if part=="warmup":continue
            line=math.floor(statistics.median(vals))+.5
            full=(sum(x>line for x in vals)+1)/(len(vals)+2)
            short=(sum(x>line for x in vals[-10:])+1)/(len(vals[-10:])+2)
            baseline=(full+short)/2
            w=[x[2] for x in prior[-5:] if number(x[2])];old=[x[2] for x in prior[-15:-5] if number(x[2])]
            dr=list(defense[dkey]) if opp else []
            rest=(datetime.date.fromisoformat(day)-datetime.date.fromisoformat(prior[-1][0])).days
            x=[logit(baseline),short,(mean(vals)-line)/spread,(mean(recent)-line)/spread,math.log1p(spread),
               math.log1p(max(0,mean(w))), (mean(w)-mean(old))/max(1,mean(old)) if old and w else 0,
               sum(dr)/(len(dr)+10) if len(dr)>=5 else 0, float(len(dr)>=5), min(30,rest),math.log1p(len(vals))]
            out.append({"date":day,"game_id":r["game_id"],"partition":part,"outcome":None if target else int(v>line),"baseline":baseline,"features":x,**({"forecast_target":True,"player_id":r["player_id"],"team":r["team"],"line":line} if target else {})})
            counts[part+"_examples"]+=1
        # No observation from this date can affect features on the same date.
        for key,row in pending:history[key].append(row)
        for (key,gid),vals in sorted(residuals.items()):defense[key].append(mean(vals))
    return out,dict(counts)
def fit(rows,epochs=50):
    if len(rows)<200 or len({r["outcome"] for r in rows})!=2:raise ValueError("insufficient training observations")
    columns=list(zip(*(r["features"] for r in rows)))
    mu=[mean(c) for c in columns];sd=[max(1e-6,statistics.pstdev(c)) for c in columns]
    data=[([1.]+[max(-8,min(8,(v-m)/s)) for v,m,s in zip(r["features"],mu,sd)],r["outcome"]) for r in rows]
    w=[0.]*(len(mu)+1)
    for epoch in range(epochs):
        grad=[0.]*len(w)
        for x,y in data:
            err=sigmoid(sum(a*b for a,b in zip(w,x)))-y
            for i,v in enumerate(x):grad[i]+=err*v
        for i in range(len(w)):w[i]-=.15*(grad[i]/len(data)+(.015*w[i] if i else 0))
    return {"means":mu,"scales":sd,"weights":w}
def predict(model,x):
    z=[1.]+[max(-8,min(8,(v-m)/s)) for v,m,s in zip(x,model["means"],model["scales"])]
    return sigmoid(sum(a*b for a,b in zip(z,model["weights"])))
def evaluate(examples):
    train=[r for r in examples if r["partition"]=="train"]
    cal=[r for r in examples if r["partition"]=="calibration"]
    hold=[r for r in examples if r["partition"]=="holdout"]
    result={"train_n":len(train),"calibration_n":len(cal),"holdout_n":len(hold),"holdout_games":len({r["game_id"] for r in hold})}
    if len(train)<200 or min(len(cal),len(hold))<100 or len({r["outcome"] for r in train})!=2:return {**result,"status":"insufficient_samples"}
    groups=[{r["game_id"] for r in g} for g in (train,cal,hold)]
    if any(groups[i]&groups[j] for i,j in ((0,1),(0,2),(1,2))):raise ValueError("game leakage across partitions")
    model=fit(train)
    calibration=[{"outcome":r["outcome"],"predictions":{"logistic":predict(model,r["features"]),"baseline":r["baseline"]}} for r in cal]
    maps={name:calibrator(calibration,name) for name in ("logistic","baseline")}
    pairs={name:[] for name in ("baseline","baseline_calibrated","logistic","logistic_calibrated")}
    for r in hold:
        y=r["outcome"];b=r["baseline"];p=predict(model,r["features"])
        for name,value in (("baseline",b),("baseline_calibrated",maps["baseline"][bin_index(b)]),("logistic",p),("logistic_calibrated",maps["logistic"][bin_index(p)])):pairs[name].append((value,y))
    return {**result,"status":"retrospective_evaluated","scores":{k:scores(v) for k,v in pairs.items()},"model":model,"calibration_maps":maps}
def run():
    before=catalog()
    report={"model":MODEL,"created_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"features":FEATURES,"prediction_display_allowed":False,"leagues":{},"scope":"retrospective synthetic half-point thresholds, conditional on participation; not sportsbook probability validation","limitations":["Historical identities and data revisions are not point-in-time snapshots","Earlier seasons have incomplete identity mapping","PropLine advanced tracking is recent only, excluded from this baseline","No historical injury snapshots or sportsbook lines","No independent prospective acceptance; no production predictions"]}
    for league,tasks in TASKS.items():
        rows=load(league)
        league_report={"input_rows":len(rows),"input_sha256":hashlib.sha256(json.dumps(rows,sort_keys=True,separators=(",",":")).encode()).hexdigest(),"split_dates":SPLITS[league],"tasks":{}}
        for metric,opp in tasks.items():
            examples,counts=make_examples(rows,metric,opp,SPLITS[league]);r=evaluate(examples);r["counts"]=counts
            league_report["tasks"][metric]=r
            print(league,metric,r["status"],r["holdout_n"],{k:round(v["brier"],5) for k,v in r.get("scores",{}).items()},flush=True)
        report["leagues"][league]=league_report
    if before!=catalog():raise ValueError("source catalog changed; rerun")
    save(CACHE/"calibrated-training-v1.json",report)
    return report
if __name__=="__main__":run()
