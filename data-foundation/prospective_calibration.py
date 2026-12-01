"""Chronological shadow calibration; never a production approval."""
import collections,datetime
from evidence_ledger import timestamp
from research_backtest import calibrator,bin_index,scores

def evaluate(rows,cutoff,min_calibration=100,min_holdout=100):
    boundary=timestamp(cutoff)
    if type(min_calibration) is not int or min_calibration<100 or type(min_holdout) is not int or min_holdout<100:raise ValueError("minimum 100 observations in each partition")
    tasks=collections.defaultdict(list);seen=set()
    for r in rows:
        key=tuple(r["key"])
        if key in seen:raise ValueError("duplicate market")
        seen.add(key)
        if not timestamp(r["captured_at"])<timestamp(r["actual_start"])<timestamp(r["observed_at"]):raise ValueError("invalid timeline")
        if type(r["outcome"]) is not int or r["outcome"] not in (0,1):raise ValueError("invalid outcome")
        if any(type(r["predictions"][m]) not in (int,float) or not 0<=r["predictions"][m]<=1 for m in ("baseline","candidate")):raise ValueError("invalid probability")
        tasks[(key[0],key[3])].append(r)
    result=[]
    for (league,metric),group in sorted(tasks.items()):
        cal=[r for r in group if timestamp(r["observed_at"])<boundary]
        hold=[r for r in group if timestamp(r["captured_at"])>=boundary]
        # No same-event overlap or observations crossing the boundary.
        if {r["key"][1] for r in cal}&{r["key"][1] for r in hold}:raise ValueError("event leakage")
        item={"league":league,"metric":metric,"calibration_n":len(cal),"holdout_n":len(hold),"holdout_events":len({r["key"][1] for r in hold}),"status":"insufficient_samples"}
        if len(cal)>=min_calibration and len(hold)>=min_holdout:
            mapping=calibrator(cal,"candidate")
            item.update(status="shadow_evaluated",mapping=mapping,baseline=scores([(r["predictions"]["baseline"],r["outcome"]) for r in hold]),raw=scores([(r["predictions"]["candidate"],r["outcome"]) for r in hold]),calibrated=scores([(mapping[bin_index(r["predictions"]["candidate"])],r["outcome"]) for r in hold]))
        result.append(item)
    return {"cutoff":cutoff,"tasks":result,"prediction_display_allowed":False,"validation_eligible":False,"scope":"diagnostic only; no independent acceptance or uncertainty gate"}

if __name__=="__main__":
    import argparse,json
    from pathlib import Path
    p=argparse.ArgumentParser();p.add_argument("scoring_report");p.add_argument("--cutoff",required=True);a=p.parse_args()
    report=json.loads(Path(a.scoring_report).read_text())
    rows=[r for r in report["records"] if r["state"]=="shadow_scored"]
    print(json.dumps(evaluate(rows,a.cutoff),indent=2,allow_nan=False))
