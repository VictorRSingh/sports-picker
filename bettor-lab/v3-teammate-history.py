"""Descriptive V3 with/without teammate participation audit; read-only database export.
No new provider calls, ticket changes, or score adjustments. Missing rows are unknown.
"""
import argparse, collections, datetime as dt, json, math, re, statistics
from pathlib import Path

METRICS=("pts","reb","ast","fg3m","stl","blk","fga","fta","minutes")
MAPPING={"points":"pts","rebounds":"reb","assists":"ast","threes":"fg3m","steals":"stl","blocks":"blk"}
def valid_id(s):
    return isinstance(s,str) and re.fullmatch(r"nba:[0-9]+",s) is not None
def number(v):
    return type(v) in (int,float) and math.isfinite(v) and v>=0
def verified(row):
    return row.get("identity_status") not in (None,"unresolved","name_conflict")
def date(s):
    return dt.date.fromisoformat(s)
def split(rows, player, teammate, team, cutoff, metric, line, side):
    if not valid_id(player) or not valid_id(teammate) or player==teammate or metric not in METRICS or side not in ("over","under") or not number(line):raise ValueError("invalid comparison")
    cutoff=date(cutoff)
    groups=collections.defaultdict(list)
    for r in rows:
        if r.get("player_id") not in (player[4:],teammate[4:]):continue
        if date(r["game_date"])>=cutoff:raise ValueError("history cutoff violation")
        if r.get("team")==team:groups[(r["player_id"],r["game_id"])].append(r)
    buckets={"both_observed":[],"teammate_zero_minutes":[],"unknown":[]}
    unknown_reasons=collections.Counter()
    for (pid,gid),matches in groups.items():
        if pid!=player[4:] or len(matches)!=1:continue
        r=matches[0]
        if not verified(r) or r.get("participation")!="observed":continue
        others=groups.get((teammate[4:],gid),[])
        group="unknown"
        reason="missing same-team game row" if not others else "duplicate teammate game rows" if len(others)>1 else "unverified participation or workload"
        if len(others)==1:
            o=others[0]
            if verified(o) and o["game_date"]==r["game_date"] and o.get("opponent")==r.get("opponent") and r.get("opponent"):
                if o.get("participation")=="observed" and number(o.get("workload")) and o["workload"]>0:group="both_observed"
                elif o.get("participation")=="zero_minutes" and number(o.get("workload")) and o["workload"]==0:group="teammate_zero_minutes"
        buckets[group].append(r)
        if group=="unknown":unknown_reasons[reason]+=1
    def summary(items):
        def vals(k):
            raw=[r.get("workload") if k=="minutes" else r.get("metrics",{}).get(k) for r in items]
            return [x for x in raw if number(x)]
        v=vals(metric)
        hits=sum(x>line if side=="over" else x<line for x in v)
        return {"games":len(items),"metricN":len(v),"hits":hits,"historicalFraction":hits/len(v) if v else None,
                "means":{k:{"n":len(xs),"mean":statistics.mean(xs) if xs else None} for k in METRICS for xs in [vals(k)]}}
    result={k:summary(v) for k,v in buckets.items()}
    result["unknownReasons"]=dict(unknown_reasons)
    result["sampleGatePassed"]=all(result[k]["metricN"]>=10 for k in ("both_observed","teammate_zero_minutes"))
    result["scope"]="zero-minute records are not proof of historical injury; missing rows remain unknown; descriptive frequencies only"
    return result

def main():
    p=argparse.ArgumentParser()
    p.add_argument("capture",type=Path);p.add_argument("context",type=Path);p.add_argument("output",type=Path)
    a=p.parse_args()
    from app_projection import reader
    from matchup_evidence import get_history
    capture=json.loads(a.capture.read_text())["payload"]
    context=json.loads(a.context.read_text())
    snapshot=capture["snapshot"];day=capture["day"]
    if context["asOf"]!=snapshot["asOf"] or context["sourceId"]!=snapshot["sourceId"]:raise ValueError("context mismatch")
    wanted={}
    contexts={(c["eventId"],c["playerId"]):c for c in context["contexts"]}
    for c in snapshot["candidates"]:
        info=contexts.get((c["eventId"],c["playerId"]),{})
        for t in info.get("teammates",[]):
            if t["status"]!="out" or not valid_id(t["playerId"]) or not valid_id(c["playerId"]):continue
            k=(c["eventId"],c["playerId"],t["playerId"],c["teamTricode"],c["metric"],c["line"],c["side"])
            wanted[k]=True
    ids={pid for k in wanted for pid in k[1:3]}
    if len(ids)>500:raise ValueError("too many historical identities")
    # Retain separate season strata; pooled evidence is descriptive, never a causal adjustment.
    season=int(day[:4])+(int(day[5:7])>=7)
    mapping={pid:pid[4:] for pid in ids}
    rows_by_season={s:get_history("NBA",s,day,mapping,reader=reader) for s in (season,season-1)}
    rows=[r for batch in rows_by_season.values() for r in batch]
    by_player=collections.defaultdict(list)
    by_season_player=collections.defaultdict(list)
    for s,batch in rows_by_season.items():
        for r in batch:
            by_player[r["player_id"]].append(r)
            by_season_player[(s,r["player_id"])].append(r)
    coverage={str(s):{"rows":len(batch),"players":len({r["player_id"] for r in batch}),"participation":dict(collections.Counter(str(r.get("participation")) for r in batch))} for s,batch in rows_by_season.items()}
    results=[]
    for event,pid,tid,team,metric,line,side in sorted(wanted):
        if metric not in MAPPING:continue
        result=split(by_player[pid[4:]]+by_player[tid[4:]],pid,tid,team,day,MAPPING[metric],line,side)
        strata={str(s):split(by_season_player[(s,pid[4:])]+by_season_player[(s,tid[4:])],pid,tid,team,day,MAPPING[metric],line,side) for s in rows_by_season}
        results.append({"eventId":event,"playerId":pid,"teammateId":tid,"team":team,"metric":metric,"line":line,"side":side,**result,"bySeason":strata})
    # Avoid inflating counts across duplicate thresholds/sides for a player pair.
    pairs={(r["eventId"],r["playerId"],r["teammateId"]):r for r in results}
    reasons=collections.Counter()
    for r in pairs.values():reasons.update(r["unknownReasons"])
    summary={"day":day,"asOf":snapshot["asOf"],"comparisons":len(results),"sampleGatePassed":sum(r["sampleGatePassed"] for r in results),"historyRows":len(rows),"seasonCoverage":coverage,"sampleGateBySeason":{str(s):sum(r["bySeason"][str(s)]["sampleGatePassed"] for r in results) for s in rows_by_season},"distinctPlayerPairs":len(pairs),"pairsWithExplicitZeroMinutes":sum(r["teammate_zero_minutes"]["games"]>0 for r in pairs.values()),"pairsWithMissingHistory":sum(r["unknownReasons"].get("missing same-team game row",0)>0 for r in pairs.values()),"unknownPairGameReasons":dict(reasons),"scoreAdjustments":0}
    with a.output.open("x") as f:json.dump({"summary":summary,"results":results},f,allow_nan=False)
    print(json.dumps(summary,indent=2))
if __name__=="__main__":main()
