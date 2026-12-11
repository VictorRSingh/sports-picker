"""Private descriptive audit joining retained participation files to existing NBA history.
No score adjustments, ticket generation, network requests, or database writes.
"""
import argparse,collections,datetime as dt,importlib.util,json,math,statistics
from pathlib import Path
def load(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+".py"))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    return m
join=load("v3-status-join")
impact=load("v3-injury-impact")
METRICS={"points":"pts","rebounds":"reb","assists":"ast","threes":"fg3m","steals":"stl","blocks":"blk"}
def number(v):
    return type(v) in (int,float) and math.isfinite(v) and v>=0
def classify(rows,tid,index,team,cutoff):
    counts=collections.Counter();groups=collections.defaultdict(list);seen=set()
    cutoff=dt.date.fromisoformat(cutoff)
    for r in rows:
        if dt.date.fromisoformat(r["game_date"])>=cutoff:raise ValueError("future game in history")
        if r["team"]!=team or r.get("participation")!="observed" or r.get("identity_status") in (None,"unresolved","name_conflict"):continue
        if not number(r.get("workload")) or r["workload"]<=0:continue
        k=(r["game_id"],r["player_id"])
        if k in seen:raise ValueError("duplicate historical game")
        seen.add(k)
        match=join.match_history(r,tid,index)
        state=match["state"]
        if state=="explicit_nonparticipation":
            state="explicit_injury" if match["reason"]=="injury" else "explicit_other_absence"
        if state=="unknown":counts[match.get("why","unknown status")]+=1
        groups[state].append(r)
    return groups,dict(counts)
def describe(groups,metric,line,side):
    if metric not in METRICS or side not in ("over","under") or not number(line):raise ValueError("invalid metric comparison")
    result={}
    for name in ("observed","explicit_injury","explicit_other_absence","roster_inferred_inactive","unknown"):
        rows=groups.get(name,[])
        vals=[r["metrics"].get(METRICS[metric]) for r in rows]
        vals=[v for v in vals if number(v)]
        workload=[r["workload"] for r in rows if number(r.get("workload"))]
        result[name]={"games":len(rows),"metricN":len(vals),"mean":statistics.mean(vals) if vals else None,"meanMinutes":statistics.mean(workload) if workload else None}
    # The threshold is solely a descriptive comparison; never a predicted probability.
    result["injurySampleGatePassed"]=result["observed"]["metricN"]>=10 and result["explicit_injury"]["metricN"]>=10
    result["anyExplicitAbsenceSampleGatePassed"]=result["observed"]["metricN"]>=10 and result["explicit_injury"]["metricN"]+result["explicit_other_absence"]["metricN"]>=10
    return result
def main():
    p=argparse.ArgumentParser()
    p.add_argument("root",type=Path);p.add_argument("previous",type=Path);p.add_argument("output",type=Path)
    a=p.parse_args()
    from pyarrow import parquet
    from app_projection import reader
    from matchup_evidence import get_history
    load("v3-status-inspect").inspect(a.root)
    previous=json.loads(a.previous.read_text())
    day=previous["summary"]["day"]
    season=int(day[:4])+(int(day[5:7])>=7)
    if season!=2027:raise ValueError("unsupported audit season")
    comparisons=previous["results"]
    if len(comparisons)>10000:raise ValueError("too many comparisons")
    ids={r["playerId"] for r in comparisons}
    import re
    if len(ids)>500 or any(not re.fullmatch(r"nba:[1-9]\d*",x) for x in ids):raise ValueError("invalid subject identity")
    indexes={};histories=collections.defaultdict(list)
    for s in (season,season-1):
        def rows(d):return parquet.read_table(a.root/f"{d}-{s}.parquet").to_pylist()
        indexes[s]=join.build_index(rows("games"),rows("team_seasons"),rows("player_game_status"),s,day)
        for r in get_history("NBA",s,day,{x:x[4:] for x in ids},reader=reader):
            histories[(s,r["player_id"])].append(r)
    cached={};results=[];unique=set();coverage=collections.Counter();unknown=collections.Counter()
    for r in comparisons:
        pid,tid,team=r["playerId"],r["teammateId"],r["team"]
        if not re.fullmatch(r"nba:[1-9]\d*",tid) or pid==tid:raise ValueError("invalid teammate identity")
        pair=(r["eventId"],pid,tid,team)
        if pair not in cached:
            pooled=collections.defaultdict(list);strata={}
            for s in indexes:
                grouped,why=classify(histories[(s,pid[4:])],tid[4:],indexes[s],team,day)
                strata[s]=grouped;unknown.update(why)
                for k,items in grouped.items():pooled[k].extend(items)
            for k,items in pooled.items():coverage[k]+=len(items)
            cached[pair]=(pooled,strata)
        pooled,strata=cached[pair]
        args=(r["metric"],r["line"],r["side"])
        result=describe(pooled,*args)
        by_season={str(s):describe(v,*args) for s,v in strata.items()}
        evaluation=impact.evaluate(pooled,strata,METRICS[r["metric"]])
        results.append({k:r[k] for k in ("eventId","playerId","teammateId","team","metric","line","side")} | result | {"bySeason":by_season,"injuryImpact":evaluation})
    summary={"day":day,"comparisons":len(results),"distinctPlayerPairs":len(cached),"pairGameCoverage":dict(coverage),"unknownReasons":dict(unknown),"injurySampleGatePassed":sum(r["injurySampleGatePassed"] for r in results),"anyExplicitAbsenceSampleGatePassed":sum(r["anyExplicitAbsenceSampleGatePassed"] for r in results),"scoreAdjustments":0,"scope":"descriptive only; retrospective status may be revised; no causal inference"}
    # Count distinct pair/metric comparisons, not repeated sides or thresholds.
    unique_impacts={(r["eventId"],r["playerId"],r["teammateId"],r["team"],r["metric"]):r["injuryImpact"]["metrics"][METRICS[r["metric"]]] for r in results}
    summary["impactEvaluation"]={"distinctPairMetrics":len(unique_impacts),"sampleGatePassed":sum(v["sampleGatePassed"] for v in unique_impacts.values()),"intervalsAvailable":sum(v["approximateInterval"] is not None for v in unique_impacts.values()),"seasonConsistency":dict(collections.Counter(v["seasonConsistency"] for v in unique_impacts.values())),"scoreAdjustments":0}
    with a.output.open("x") as f:json.dump({"summary":summary,"results":results},f,allow_nan=False)
    print(json.dumps(summary,indent=2))
if __name__=="__main__":main()
