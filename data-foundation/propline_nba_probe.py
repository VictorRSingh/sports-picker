"""Bounded NBA box-score evaluation. No database writes or production publication."""
import argparse,datetime,fcntl,json,math,re,time,urllib.error
from collections import Counter,defaultdict
from zoneinfo import ZoneInfo
import propline_sync as pl

SPORT="basketball_nba"
CORE=("points","rebounds","assists","threes","steals","blocks","turnovers","minutes")
ZONE=ZoneInfo("America/Toronto")
def event_date(e):
    dt=datetime.datetime.fromisoformat(e["commence_time"].replace("Z","+00:00"))
    if dt.tzinfo is None:raise ValueError("timezone missing")
    return dt.astimezone(ZONE).date()
def select_events(raw,after,today):
    if not isinstance(raw,list):raise ValueError("unexpected scores response")
    found={}
    for e in raw:
        if e.get("sport_key")!=SPORT:raise ValueError("wrong sport")
        if e.get("status")!="final":continue
        day=event_date(e)
        if not after<day<today:continue
        eid=str(e.get("id",""))
        if not re.fullmatch(r"[0-9]{1,24}",eid):raise ValueError("invalid event ID")
        if eid in found:raise ValueError("duplicate event ID")
        if not all(type(e.get(k)) is int and e[k]>=0 for k in ("home_score","away_score")):raise ValueError("invalid final score")
        found[eid]=e
    return sorted(found.values(),key=lambda e:(event_date(e),e["commence_time"],str(e["id"])))
def inspect(event,data):
    if not isinstance(data,dict) or str(data.get("id"))!=str(event["id"]) or data.get("sport_key")!=SPORT or data.get("status")!="final":raise ValueError("not matching final box score")
    for k in ("home_team","away_team","home_score","away_score"):
        if data.get(k)!=event.get(k):raise ValueError("score or team mismatch")
    if event_date(data)!=event_date(event):raise ValueError("game date mismatch")
    if not isinstance(data.get("stats"),list):raise ValueError("missing stats")
    players={};unresolved=0;conflicts=0;stat_types=Counter()
    for row in data["stats"]:
        if not isinstance(row,dict):raise ValueError("invalid stat row")
        name=row.get("player_name");pid=row.get("player_id");stat=row.get("stat_type");value=row.get("stat_value");team=row.get("team_abbr")
        if not name:continue
        if not isinstance(pid,str) or not re.fullmatch(r"nba:[0-9]{1,24}",pid) or not isinstance(team,str) or not team:
            unresolved+=1;continue
        if not isinstance(stat,str) or type(value) not in (int,float) or not math.isfinite(value):raise ValueError("invalid stat value")
        entry=players.setdefault(pid,{"team":team,"stats":{}})
        if entry["team"]!=team:raise ValueError("player team conflict")
        if stat in entry["stats"]:
            if entry["stats"][stat]!=value:conflicts+=1
            continue
        entry["stats"][stat]=value;stat_types[stat]+=1
    active=[v for v in players.values() if v["stats"].get("minutes",0)>0]
    missing={s:sum(s not in v["stats"] for v in active) for s in CORE}
    no_minutes=sum("minutes" not in v["stats"] for v in players.values())
    scores=defaultdict(float);minutes=defaultdict(float)
    for v in players.values():
        if "points" in v["stats"]:scores[v["team"]]+=v["stats"]["points"]
        if "minutes" in v["stats"]:minutes[v["team"]]+=v["stats"]["minutes"]
    score_match=len(scores)==2 and sorted(scores.values())==sorted([event["home_score"],event["away_score"]])
    teams=Counter(v["team"] for v in active)
    valid=score_match and len(teams)==2 and min(teams.values(),default=0)>=5 and not any(missing.values()) and no_minutes==0 and unresolved==0 and conflicts==0
    return {"event_id":str(event["id"]),"game_date":str(event_date(event)),"teams":[event["away_team"],event["home_team"]],"final_score":[event["away_score"],event["home_score"]],"players":len(players),"active_players":len(active),"active_by_team":dict(teams),"stat_types":dict(stat_types),"raw_rows":len(data["stats"]),"missing_core_active":missing,"players_without_minutes":no_minutes,"unresolved_stat_rows":unresolved,"duplicate_conflicts":conflicts,"player_points_by_team":dict(scores),"minutes_by_team":dict(minutes),"score_totals_match_unordered":score_match,"sample_complete":valid}
def run(limit):
    today=pl.now().astimezone(ZONE).date()
    after=datetime.date.fromisoformat(pl.read(pl.CACHE/"luma-status.json",{})["2027"]["last"])
    report={"checked_at":pl.now().isoformat(),"scope":"private provider evaluation, no database publication","luma_last":str(after),"today":str(today),"sample":[],"errors":[]}
    report_path=pl.CACHE/"propline-nba-probe.json"
    with (pl.CACHE/".propline.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        try:
            if not pl.KEY.is_file() or pl.KEY.stat().st_mode&0o077:raise ValueError("private key required")
            key=pl.KEY.read_text().strip()
            if not key:raise ValueError("empty key")
            day=pl.now().date().isoformat();path=pl.CACHE/"propline-quota.json";q=pl.read(path,pl.ledger(day))
            if q.get("day")!=day:
                previous=q.get("blocked_until",0);q=pl.ledger(day);q["blocked_until"]=previous
            raw=pl.fetch(SPORT,"scores?days_from=8",q,key,path)
            events=select_events(raw,after,today)
            report["final_events_in_gap"]=len(events)
            report["final_games_by_date"]=dict(Counter(str(event_date(e)) for e in events))
            report["latest_final_date"]=str(event_date(events[-1])) if events else None
            # Choose earliest, middle, latest to test more than one day.
            chosen=events if len(events)<=limit else [events[round(i*(len(events)-1)/(limit-1))] for i in range(limit)] if limit>1 else [events[-1]]
            for e in chosen:
                time.sleep(.5)
                try:
                    raw=pl.fetch(SPORT,"events/"+str(e["id"])+"/stats",q,key,path)
                    report["sample"].append(inspect(e,raw))
                    # Save only evaluated sample, separately from production data.
                    if report["sample"][-1]["sample_complete"]:
                        pl.save(pl.CACHE/("propline-nba-probe-event-"+str(e["id"])+".json"),raw)
                except Exception as exc:
                    report["errors"].append({"event_id":str(e["id"]),"type":type(exc).__name__,"http_status":getattr(exc,"code",None)})
                    if getattr(exc,"code",None) in (401,403,429) or not pl.permitted(q):break
            report["quota_remaining"]=q.get("provider_remaining")
            report["status"]="sample_passed" if len(report["sample"])==len(chosen) and chosen and all(e["sample_complete"] for e in report["sample"]) and not report["errors"] else "review_required"
        except Exception as exc:
            report["errors"].append({"type":type(exc).__name__,"http_status":getattr(exc,"code",None)})
            report["status"]="failed"
        finally:pl.save(report_path,report)
    print(json.dumps(report,indent=2))
    return 0 if report["status"]=="sample_passed" else 1
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--limit",type=int,choices=range(1,11),default=3);a=p.parse_args()
    raise SystemExit(run(a.limit))
