"""One-off, quota-guarded NBA evidence capture into a caller-owned private directory.
No changes to the production projections, schedules or database. The existing shared
provider quota ledger is updated; exactly three provider requests maximum.
"""
import datetime as dt, fcntl, hashlib, json, sys
from pathlib import Path
from zoneinfo import ZoneInfo
import propline_sync as pl
from odds_sync import normalize, MARKETS, BOOKS, canonical
from app_projection import reader
from matchup_evidence import exact_crosswalk, get_history
from research_evidence import eligible, number
import urllib.parse

def history_records(season,today,selected):
    histories=eligible(get_history("NBA",season,today,selected,reader=reader)) if selected else []
    prior=eligible(get_history("NBA",season-1,today,selected,reader=reader)) if selected else []
    current_keys={(r["player_id"],r["game_id"]) for r in histories}
    histories += [{**r,"priorSeason":True} for r in prior if (r["player_id"],r["game_id"]) not in current_keys]
    records=[]
    for r in histories:
        if r["game_date"]>=today:raise ValueError("history cutoff violated")
        records.append({"player_id":r["player_id"],"game_id":r["game_id"],"priorSeason":r.get("priorSeason",False),"date":r["game_date"],"team":r["team"],"opponent":r["opponent"],"minutes":r["workload"] if number(r["workload"]) else None,"metrics":{k:v for k,v in r["metrics"].items() if k in ("pts","reb","ast","fg3m","stl","blk") and number(v)}})
    return records

def main(root):
    root=Path(root)
    if not root.is_dir() or root.is_symlink() or root.stat().st_mode & 0o077:
        raise ValueError("private capture directory required")
    with (pl.CACHE/".propline.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if not pl.KEY.is_file() or pl.KEY.stat().st_mode & 0o077: raise ValueError("private provider key required")
        key=pl.KEY.read_text().strip()
        qpath=pl.CACHE/"propline-quota.json"
        day=pl.now().date().isoformat()
        q=pl.read(qpath,pl.ledger(day))
        if q.get("day")!=day:
            prev=q.get("blocked_until",0);q=pl.ledger(day);q["blocked_until"]=prev
        sport="basketball_nba"
        def fetch(endpoint):
            if not pl.permitted(q):raise RuntimeError("quota guard")
            payload=pl.fetch(sport,endpoint,q,key,qpath)
            return {"fetched_at":pl.now().isoformat(),"payload":payload}
        odds=fetch("odds?"+urllib.parse.urlencode({"markets":",".join(MARKETS[sport]),"bookmakers":",".join(BOOKS)}))
        lineups=fetch("lineups")
        injuries=fetch("injuries")
    # Validate existing provider contracts; no publishing or database writes.
    pl.normalize(sport,"lineups",lineups["payload"])
    pl.normalize(sport,"injuries",injuries["payload"])
    prices=normalize(sport,odds["payload"],odds["fetched_at"])
    today=pl.now().astimezone(ZoneInfo("America/Toronto")).date().isoformat()
    mapping=exact_crosswalk(reader("SELECT coalesce(json_agg(json_build_array(player_id,metrics->>'nba_person_id')),'[]') FROM propline_basketball_nba_players_ids.records"))
    games=[e for e in lineups["payload"]["games"] if e.get("game_date")==today]
    selected={str(p["player_id"]):mapping[str(p["player_id"])] for e in games for t in e["teams"] for p in t["players"] if str(p["player_id"]) in mapping}
    season=int(today[:4])+(int(today[5:7])>=7)
    records=history_records(season,today,selected)
    result={"version":1,"generated_at":pl.now().isoformat(),"date":today,"odds":{"fetched_at":odds["fetched_at"],"source_sha256":hashlib.sha256(canonical(odds["payload"])).hexdigest(),"rows":prices["rows"]},"lineups":lineups,"injuries":injuries,"crosswalk":selected,"history":records,"scope":"private captured provider evidence, not authenticated official availability or calibrated predictions"}
    data=json.dumps(result,allow_nan=False,separators=(",",":")).encode()
    if len(data)>32*1024**2:raise ValueError("capture exceeds size limit")
    with (root/"capture.json").open("xb") as f:f.write(data)
    print(json.dumps({"date":today,"quote_rows":len(prices["rows"]),"lineup_games_today":len(games),"mapped_players":len(selected),"history_rows":len(records),"provider_remaining":q.get("provider_remaining")}))
if __name__=="__main__":main(sys.argv[1])
