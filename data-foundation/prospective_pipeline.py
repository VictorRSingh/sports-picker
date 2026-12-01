"""Quota-guarded explicit refresh and private capture; never publish forecasts."""
import argparse,fcntl,json
from app_projection import ROOT
from evidence_ledger import catalog,now
from odds_sync import run as odds_refresh
from research_refresh import refresh,validate
from prospective_capture import capture,persist,ARCHIVE
from prospective_score import load_snapshot
from propline_sync import save

SPORTS=("basketball_nba","football_nfl")
def pipeline(acquire=False,record=False,fetch=odds_refresh,rebuild=refresh,capturer=capture,writer=persist):
    if acquire:
        for sport in SPORTS: fetch(sport)
        rebuild()
    before=catalog()
    p=capturer()
    ctx=json.loads((ROOT/"price-context.json").read_text())
    events={(e["league"],e["event_id"]):e for e in ctx["events"]}
    for r in p["records"]:
        league,eid,pid,_,_=r["key"]
        event=events[(league,eid)]
        players=[x for x in event["players"] if x["provider_player_id"]==pid]
        if len(players)!=1:raise ValueError("ambiguous frozen player identity")
        player=players[0]
        r["identity"]={"historical_player_id":player["historical_player_id"],"team":player["last_observed_team"],"game_date":event["game_date"]}
    if before!=catalog() or validate(ROOT)!=p["projection_sha256"]:raise ValueError("source changed")
    result={"checked_at":now().isoformat(),"eligible":len(p["records"]),"excluded":len(p["excluded"]),"recorded":False,"prediction_display_allowed":False}
    if record and p["records"]:
        path=writer(p);load_snapshot(path);result.update(recorded=True,snapshot=path.name)
    return result

def main(acquire,record):
    ARCHIVE.mkdir(mode=0o700,exist_ok=True)
    if ARCHIVE.is_symlink() or ARCHIVE.stat().st_mode&0o077:raise ValueError("private archive required")
    with (ARCHIVE/".runner.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        result=pipeline(acquire,record);save(ARCHIVE/"pipeline-status.json",result);return result
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--refresh-odds",action="store_true");p.add_argument("--record",action="store_true");a=p.parse_args()
    print(json.dumps(main(a.refresh_odds,a.record),indent=2))
