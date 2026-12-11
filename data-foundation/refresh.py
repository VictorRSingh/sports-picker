"""Daily pilot refresh, with staged validation and last-known-good databases."""
import datetime, fcntl, json, os, shutil, sqlite3, tempfile, urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo
import ingest, nhl_season, nhl_analytics
CACHE=ingest.CACHE
def download(url,path,cap):
    req=urllib.request.Request(url,headers={"User-Agent":"SportsPicker-PrivateAnalytics/0.1"})
    size=0
    with urllib.request.urlopen(req,timeout=30) as r,path.open("wb") as out:
        while chunk:=r.read(1024*1024):
            size+=len(chunk)
            if size>cap:raise ValueError("download limit")
            out.write(chunk)
    if not size:raise ValueError("empty file")
def count(path,sql):
    if not path.exists():return 0
    with sqlite3.connect(path) as c:return c.execute(sql).fetchone()[0]
def verify(new,old,sql):
    with sqlite3.connect(new) as c:
        if c.execute("PRAGMA integrity_check").fetchone()[0]!="ok":raise ValueError("database integrity")
    n=count(new,sql);before=count(old,sql)
    if n<max(1,before*.95):raise ValueError("unexpected coverage decrease")
    return n
def refresh_nfl(stage):
    # Refresh current season and schedule; closed seasons/MLB archives are kept cached.
    changed={"nfl-2026.csv","nfl-games.csv"}
    for name,url in ingest.URLS.items():
        if name in changed:download(url,stage/name,65*1024**2)
        else:os.link(CACHE/name,stage/name)
    db=stage/"pilot.sqlite"
    ingest.CACHE=stage
    try:ingest.import_all(db)
    finally:ingest.CACHE=CACHE
    n=verify(db,CACHE/db.name,"SELECT count(*) FROM player_stats WHERE league='NFL'")
    with sqlite3.connect(db) as c:
        latest=c.execute("SELECT max(g.game_date) FROM games g JOIN player_stats s USING(league,game_id) WHERE g.league='NFL'").fetchone()[0]
    for name in changed:os.replace(stage/name,CACHE/name)
    os.replace(db,CACHE/db.name)
    return {"records":n,"latest_game_date":latest}
def refresh_nhl(stage):
    for kind in nhl_season.KINDS:
        name=f"nhl-2026-{kind}.csv";download(nhl_season.url(kind),stage/name,10*1024**2)
    db=stage/"nhl-season.sqlite";nhl_season.load(stage,db)
    n=verify(db,CACHE/db.name,"SELECT count(*) FROM season_totals")
    for kind in nhl_season.KINDS:
        name=f"nhl-2026-{kind}.csv";os.replace(stage/name,CACHE/name)
    os.replace(db,CACHE/db.name)
    return {"records":n,"granularity":"season totals; source does not include latest game date"}
def refresh_nhl_teams(stage):
    raw=stage/"nhl-moneypuck-teams.csv";download(nhl_analytics.SOURCE,raw,160*1024**2)
    db=stage/"nhl-analytics.sqlite";nhl_analytics.load(raw,db)
    n=verify(db,CACHE/db.name,"SELECT count(*) FROM team_game")
    with sqlite3.connect(db) as c:latest=c.execute("SELECT max(game_date) FROM team_game").fetchone()[0]
    os.replace(raw,CACHE/raw.name);os.replace(db,CACHE/db.name)
    return {"records":n,"latest_game_date":latest}
def main(scheduled=False):
    now=datetime.datetime.now(datetime.timezone.utc)
    if scheduled and now.astimezone(ZoneInfo("America/Toronto")).hour!=6:return 0
    with (CACHE/".refresh.lock").open("a") as lock:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:return 0
        file=CACHE/"refresh-status.json"
        try:status=json.loads(file.read_text())
        except (FileNotFoundError,ValueError):status={}
        failed=False
        nhl_blocked=False
        for name,action in (("nfl",refresh_nfl),("nhl_season",refresh_nhl),("nhl_teams",refresh_nhl_teams)):
            old=status.get(name,{})
            try:
                if name.startswith("nhl") and nhl_blocked:raise RuntimeError("skipped after provider access/rate limit response")
                with tempfile.TemporaryDirectory(dir=CACHE,prefix="refresh-") as d:result=action(Path(d))
                status[name]={"status":"ok","checked_at":now.isoformat(),"last_success":now.isoformat(),**result}
            except Exception as e:
                if name.startswith("nhl") and getattr(e,"code",None) in (403,429):nhl_blocked=True
                failed=True;status[name]={**old,"status":"failed","checked_at":now.isoformat(),"error":type(e).__name__+": "+str(e)[:180]}
            print(name,json.dumps(status[name]),flush=True)
            tmp=file.with_suffix(".tmp");tmp.write_text(json.dumps(status,indent=2));tmp.replace(file)
        return int(failed)
if __name__=="__main__":
    import argparse
    p=argparse.ArgumentParser();p.add_argument("--scheduled",action="store_true");a=p.parse_args()
    raise SystemExit(main(a.scheduled))
