"""Private, read-only app projection. No prediction, raw sources, or odds."""
import datetime,json,os,subprocess,tempfile
from pathlib import Path
from matchup_evidence import report,SPORTS
from research_evidence import eligible,number
from collections import defaultdict
ROOT=Path.home()/".local/share/sports-picker-data/app-projection"
def reader(sql):
    p=subprocess.run(["docker","exec","sports-data-db","psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","sports_owner","-d","sports_data","-c","BEGIN READ ONLY; SET LOCAL ROLE sports_app_reader; "+sql+"; COMMIT"],capture_output=True,text=True,check=True,timeout=90)
    return json.loads(p.stdout)
def attach_recent(r,source_rows):
    histories=defaultdict(list)
    for row in source_rows:
        if row["game_date"]>=r["history_as_of_exclusive"]:raise ValueError("history cutoff violated")
        histories[(row["player_id"],row["team"])].append(row)
    for player in r["players"]:
        rows=histories[(player["historical_player_id"],player["team"])] if player["historical_player_id"] else []
        rows=sorted(rows,key=lambda x:(x["game_date"],x["game_id"]),reverse=True)
        metrics=tuple(player["performance"])
        player["recent_observations"]=[{"date":h["game_date"],"team":h["team"],"metrics":{m:h["metrics"].get(m) if number(h["metrics"].get(m)) else None for m in metrics}} for h in reversed(eligible(rows)[:15])] if metrics else []
    return r
def make():
    out={"version":1,"generated_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"scope":"saved lineup snapshots and historical descriptive evidence; not live schedule or prices","leagues":{},"events":[]}
    for league in ("NFL","NBA","NHL","MLB"):
        out["leagues"][league]={"state":"descriptive_only" if league in SPORTS else "disabled_incomplete_data","predictions_enabled":False,"odds_enabled":False}
    for league,sport in SPORTS.items():
        ids=reader(f"SELECT coalesce(json_agg(event_id ORDER BY event_id),'[]') FROM (SELECT DISTINCT event_id FROM propline_{sport}_lineups.records) r")
        if not ids or len(ids)>100:raise ValueError("unexpected lineup event coverage")
        for event_id in ids:
            bundle=report(league,event_id,include_inputs=True,reader=reader)
            r=bundle["report"]
            # Bounded same-team observations, using the same eligibility and cutoff as the summaries.
            # Do not publish raw source rows, game IDs, workload, or private validation artifacts.
            attach_recent(r,bundle["historical_rows"])
            out["events"].append(r)
    return out
def publish(root=ROOT):
    root.mkdir(parents=True,exist_ok=True,mode=0o700)
    if root.is_symlink() or root.stat().st_mode&0o077:raise ValueError("projection directory must be private")
    data=make()
    raw=json.dumps(data,allow_nan=False,separators=(",",":")).encode()
    if len(raw)>32*1024**2:raise ValueError("projection too large")
    with tempfile.NamedTemporaryFile(dir=root,delete=False) as f:
        p=Path(f.name)
        try:
            f.write(raw);f.flush();os.fsync(f.fileno());os.replace(p,root/"research.json")
        finally:
            if p.exists():p.unlink()
    print("projection",len(data["events"]),"events",sum(len(r["players"]) for r in data["events"]),"listed players",len(raw),"bytes",flush=True)
if __name__=="__main__":publish()
