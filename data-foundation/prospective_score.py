"""Score private shadow captures against supplied evidence; never authorize display."""
import argparse, collections, json
from pathlib import Path
from evidence_ledger import digest, timestamp
from prospective_capture import PROTOCOL
from research_backtest import scores
from research_evidence import number

def load_snapshot(path):
    path=Path(path)
    if path.is_symlink() or not path.is_file(): raise ValueError("regular snapshot required")
    payload=json.loads(path.read_text())
    if path.name!=digest(payload)+".json": raise ValueError("snapshot digest mismatch")
    if payload["protocol"]!=PROTOCOL: raise ValueError("unknown protocol")
    return payload

def evaluate(snapshots, observations):
    # First captured market only; repeated snapshots cannot inflate sample size.
    cohort={}
    for s in sorted(snapshots,key=lambda s:(timestamp(s["captured_at"]),digest(s))):
        if s["protocol"]!=PROTOCOL: raise ValueError("unknown protocol")
        for r in s["records"]:
            cohort.setdefault(tuple(r["key"]),(s,r))
    index=collections.defaultdict(list)
    for o in observations: index[tuple(o["key"])].append(o)
    results=[]; groups=collections.defaultdict(list)
    for key,(s,r) in sorted(cohort.items()):
        result={"key":list(key),"snapshot_id":digest(s),"state":"missing_outcome","validation_eligible":False}
        matches=index[key]
        if len(matches)>1: result["state"]="ambiguous_outcome"
        elif len(matches)==1:
            o=matches[0]
            if o.get("final") is not True: result["state"]="final_unverified"
            elif o.get("participation")!="observed": result["state"]="participation_unverified"
            elif not number(o.get("value")) or o["value"]%1: result["state"]="statistic_unavailable"
            elif not o.get("actual_start") or not o.get("observed_at"): result["state"]="timing_unverified"
            elif not timestamp(s["captured_at"])<timestamp(o["actual_start"])<timestamp(o["observed_at"]): result["state"]="timing_conflict"
            elif not o.get("source_reference"): result["state"]="source_unavailable"
            else:
                y=int(o["value"]>float(key[-1]))
                result.update(state="shadow_scored",value=o["value"],outcome=y,source_reference=o["source_reference"],captured_at=s["captured_at"],actual_start=o["actual_start"],observed_at=o["observed_at"],predictions={"baseline":r["estimate"]["baseline"]["over"],"candidate":r["estimate"]["experimental"]["over"]})
                groups[(key[0],key[3])].append((r["estimate"]["baseline"]["over"],r["estimate"]["experimental"]["over"],y,key[1]))
        results.append(result)
    metrics=[]
    for (league,metric),rows in sorted(groups.items()):
        metrics.append({"league":league,"metric":metric,"distinct_events":len({r[3] for r in rows}),"baseline":scores([(a,y) for a,b,y,g in rows]),"candidate":scores([(b,y) for a,b,y,g in rows])})
    return {"scope":"shadow diagnostics using supplied, not independently authenticated evidence","prediction_display_allowed":False,"validation_eligible":False,"cohort_size":len(cohort),"states":dict(collections.Counter(r["state"] for r in results)),"metrics":metrics,"records":results}

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("observations");p.add_argument("snapshots",nargs="+");a=p.parse_args()
    print(json.dumps(evaluate([load_snapshot(s) for s in a.snapshots],json.loads(Path(a.observations).read_text())),indent=2,allow_nan=False))
