"""Private final-result collection using the existing PropLine quota and validation.
Explicit invocation only. Does not write production database, projections or wagers.
"""
import datetime as dt, fcntl, hashlib, json, re, sys
from pathlib import Path
import propline_sync as pl
from propline_nba_backfill import rows, TEAMS
from evidence_ledger import timestamp

SPORT="basketball_nba"
def collect(request, fetch, now):
    wanted=request.get("events")
    if not isinstance(wanted,list) or len(wanted)>16:raise ValueError("invalid event list")
    index={}
    for e in wanted:
        eid=e.get("eventId")
        if not isinstance(eid,str) or not re.fullmatch(r"[0-9]{1,24}",eid) or eid in index:raise ValueError("invalid/duplicate event")
        if e.get("homeTeam") not in TEAMS or e.get("awayTeam") not in TEAMS or e["homeTeam"]==e["awayTeam"]:raise ValueError("invalid team identity")
        if timestamp(e["startsAt"]) + dt.timedelta(hours=2)>now:continue
        index[eid]=e
    result={"version":1,"source":"PropLine API","observedAt":now.isoformat(),"events":[],"diagnostics":[]}
    if not index:return result
    scores=fetch("scores?days_from=8")
    if not isinstance(scores,list):raise ValueError("invalid score feed")
    for eid,e in index.items():
        matches=[x for x in scores if str(x.get("id"))==eid and x.get("sport_key")==SPORT]
        if len(matches)!=1:result["diagnostics"].append({"eventId":eid,"state":"missing-or-ambiguous"});continue
        score=matches[0]
        if score.get("status")!="final":result["diagnostics"].append({"eventId":eid,"state":"not-final"});continue
        try:
            if score["home_team"]!=e["homeTeam"] or score["away_team"]!=e["awayTeam"] or abs((timestamp(score["commence_time"])-timestamp(e["startsAt"])).total_seconds())>1800:raise ValueError("frozen event metadata mismatch")
            if not all(type(score.get(k)) is int and score[k]>=0 for k in ("home_score","away_score")):raise ValueError("invalid final scores")
            box=fetch("events/"+eid+"/stats")
            if abs((timestamp(box["commence_time"])-timestamp(score["commence_time"])).total_seconds())>1800:raise ValueError("box start metadata mismatch")
            normalized=rows(score,box)
            # Existing validator checks player identity, complete stat groups, ordered team points, and minutes.
            players=[]
            for r in normalized:
                metrics=json.loads(r[8])
                players.append({"playerId":"nba:"+r[2],"team":r[4],"minutes":metrics["minutes"],"metrics":{k:metrics[k] for k in ("points","rebounds","assists","threes","steals","blocks")}})
            result["events"].append({"eventId":eid,"status":"final","startsAt":score["commence_time"],"homeTeam":score["home_team"],"awayTeam":score["away_team"],"homeTricode":TEAMS[score["home_team"]],"awayTricode":TEAMS[score["away_team"]],"homeScore":score["home_score"],"awayScore":score["away_score"],"players":players,"sourceSha256":hashlib.sha256(json.dumps({"score":score,"box":box},sort_keys=True,separators=(",",":"),allow_nan=False).encode()).hexdigest(),"actualStartVerified":False})
            result["diagnostics"].append({"eventId":eid,"state":"provider-final"})
        except Exception as exc:
            result["diagnostics"].append({"eventId":eid,"state":"unresolved","error":type(exc).__name__,"httpStatus":getattr(exc,"code",None)})
            if getattr(exc,"code",None) in (401,403,429):break
    return result
def main(root):
    root=Path(root)
    if not root.is_dir() or root.is_symlink() or root.stat().st_mode&0o077:raise ValueError("private directory required")
    request=json.loads((root/"request.json").read_text())
    with (pl.CACHE/".propline.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if not pl.KEY.is_file() or pl.KEY.stat().st_mode&0o077:raise ValueError("private provider key required")
        key=pl.KEY.read_text().strip();path=pl.CACHE/"propline-quota.json";day=pl.now().date().isoformat()
        q=pl.read(path,pl.ledger(day))
        if q.get("day")!=day:
            prev=q.get("blocked_until",0);q=pl.ledger(day);q["blocked_until"]=prev
        result=collect(request,lambda endpoint:pl.fetch(SPORT,endpoint,q,key,path),pl.now())
    raw=json.dumps(result,allow_nan=False,separators=(",",":")).encode()
    if len(raw)>16*1024**2:raise ValueError("result too large")
    with (root/"results.json").open("xb") as f:f.write(raw)
    print(json.dumps({"events":len(result["events"]),"diagnostics":result["diagnostics"],"quota_remaining":q.get("provider_remaining")}))
if __name__=="__main__":main(sys.argv[1])
