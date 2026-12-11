"""Historical lineup/workload research only; no score adjustment or ticket changes."""
import argparse,collections,datetime as dt,importlib.util,json,re,statistics
from pathlib import Path
def load(name):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(name+".py"))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
join=load("v3-status-join")
impact=load("v3-injury-impact")
METRICS=("minutes","pts","reb","ast","fg3m","fga","fta","tov")
def build_lineups(games,teams,statuses,season,cutoff):
    index=join.build_index(games,teams,statuses,season,cutoff)
    by_id,_,evidence=index
    starters=collections.defaultdict(set)
    bad=set()
    for r in statuses:
        gid=join.game_id(r["game_id"]);pid=str(r["player_id"])
        e=evidence.get((gid,pid))
        if not e:continue
        key=(gid,e["team"])
        if type(r.get("starter")) is not bool:
            if e["state"]=="observed":bad.add(key)
            continue
        if r["starter"]:
            if e["state"]!="observed":bad.add(key)
            else:starters[key].add(pid)
    complete={k:v for k,v in starters.items() if len(v)==5 and k not in bad}
    team_games=collections.defaultdict(list)
    for gid,(day,teams) in by_id.items():
        for team in teams:team_games[team].append((day,gid))
    for v in team_games.values():v.sort()
    return index,complete,team_games
def context(row,data):
    index,complete,team_games=data
    by_id,by_match,evidence=index
    pid=str(row["player_id"]);team=row["team"];opp=row["opponent"]
    if row.get("participation")!="observed" or row.get("identity_status") in (None,"unresolved","name_conflict"):
        return {"state":"unknown","why":"subject unverified"}
    day=join.day(row["game_date"]);k=(day,tuple(sorted((team,opp))))
    raw=str(row["game_id"]);gid=join.game_id(raw)
    if gid is None and raw.startswith("pl-") and len(by_match.get(k,[]))==1:gid=by_match[k][0]
    if by_id.get(gid)!=k or evidence.get((gid,pid),{}).get("team")!=team or evidence.get((gid,pid),{}).get("state")!="observed":
        return {"state":"unknown","why":"game or subject mismatch"}
    if (gid,team) not in complete:return {"state":"unknown","why":"current lineup incomplete"}
    # Use only strictly earlier dates in this season, never later games or same-day ordering.
    prior=[g for d,g in team_games[team] if d<day][-10:]
    known=[complete[(g,team)] for g in prior if (g,team) in complete]
    if len(known)<8:return {"state":"unknown","why":"insufficient prior complete lineups"}
    frequencies=collections.Counter(p for s in known for p in s)
    regular=sorted(p for p,n in frequencies.items() if p!=pid and n*5>=len(known)*3)
    if len(regular)<3:return {"state":"unknown","why":"insufficient established starter teammates"}
    statuses=[evidence.get((gid,p),{}) for p in regular]
    states=[("unknown" if e.get("team")!=team else "played" if e["state"]=="observed" else "injury" if e["state"]=="explicit_nonparticipation" and e["reason"]=="injury" else "other_absence" if e["state"]=="explicit_nonparticipation" else "unknown") for e in statuses]
    counts=dict(collections.Counter(states))
    if counts.get("unknown",0) or counts.get("other_absence",0):state="mixed_or_unknown"
    elif counts.get("injury",0)>=2:state="multiple_injury_absences"
    elif counts.get("injury",0)==1:state="one_injury_absence"
    else:state="all_regular_teammates_played"
    return {"state":state,"subjectRole":"starter" if pid in complete[(gid,team)] else "bench","regularTeammateCount":len(regular),"priorCompleteGames":len(known),"counts":counts}
def summarize(groups):
    out={}
    for role in ("starter","bench"):
        baseline=groups.get((role,"all_regular_teammates_played"),[])
        for state in ("one_injury_absence","multiple_injury_absences"):
            other=groups.get((role,state),[])
            out[role+":"+state]={"baselineGames":len(baseline),"comparisonGames":len(other),"metrics":{m:impact.contrast(impact.values(baseline,m),impact.values(other,m)) for m in METRICS}}
    return out
def main():
    p=argparse.ArgumentParser();p.add_argument("root",type=Path);p.add_argument("previous",type=Path);p.add_argument("output",type=Path);a=p.parse_args()
    from pyarrow import parquet
    from app_projection import reader
    from matchup_evidence import get_history
    load("v3-status-inspect").inspect(a.root)
    previous=json.loads(a.previous.read_text());day=previous["summary"]["day"]
    season=int(day[:4])+(int(day[5:7])>=7)
    if season!=2027:raise ValueError("unsupported season")
    subjects={(r["playerId"],r["team"]) for r in previous["results"]}
    if len(subjects)>500 or any(not re.fullmatch(r"nba:[1-9]\d*",pid) or not re.fullmatch(r"[A-Z]{2,3}",team) for pid,team in subjects):raise ValueError("invalid subject identity")
    mapping={pid:pid[4:] for pid,team in subjects}
    coverage=collections.Counter();why=collections.Counter();results=[];by_subject=collections.defaultdict(dict)
    for s in (season-1,season):
        def rows(d):return parquet.read_table(a.root/f"{d}-{s}.parquet").to_pylist()
        data=build_lineups(rows("games"),rows("team_seasons"),rows("player_game_status"),s,day)
        histories=collections.defaultdict(list)
        for r in get_history("NBA",s,day,mapping,reader=reader):histories[(r["player_id"],r["team"])].append(r)
        for pid,team in sorted(subjects):
            groups=collections.defaultdict(list);seen=set()
            for r in histories[(pid[4:],team)]:
                if join.day(r["game_date"])>=join.day(day):raise ValueError("future history")
                if r["game_id"] in seen:raise ValueError("duplicate history")
                seen.add(r["game_id"])
                if r.get("participation")!="observed" or not impact.valid(r.get("workload")) or r["workload"]<=0:continue
                c=context(r,data);coverage[c["state"]]+=1
                if "why" in c:why[c["why"]]+=1
                if c["state"] in ("all_regular_teammates_played","one_injury_absence","multiple_injury_absences"):
                    groups[(c["subjectRole"],c["state"])].append(r)
            by_subject[(pid,team)][s]=summarize(groups)
    for (pid,team),strata in sorted(by_subject.items()):
        results.append({"playerId":pid,"team":team,"bySeason":strata})
    n=sum(m["sampleGatePassed"] for r in results for strata in r["bySeason"].values() for g in strata.values() for m in g["metrics"].values())
    summary={"day":day,"subjects":len(subjects),"coverage":dict(coverage),"unknownReasons":dict(why),"seasonRoleMetricContrastsPassingSampleGate":n,"scoreAdjustments":0,"scope":"descriptive only; regular starter proxy based on prior 10 team games (at least 8 complete lineups, >=60% starts); explicit injury only; same observed subject role; no causal or predictive inference"}
    with a.output.open("x") as f:json.dump({"summary":summary,"results":results},f,allow_nan=False)
    print(json.dumps(summary,indent=2))
if __name__=="__main__":main()
