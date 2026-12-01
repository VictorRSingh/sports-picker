"""Coordinate pilot refresh and PostgreSQL publication. No bulk NHL player download."""
import datetime,fcntl,json,os,subprocess,tempfile
from zoneinfo import ZoneInfo
from pathlib import Path
import refresh,extra_stats,participation,postgres_import,luma_sync,availability,pbp_refresh
CACHE=refresh.CACHE
ROOT=CACHE.parent
def nfl_extra():
    with tempfile.TemporaryDirectory(dir=CACHE,prefix="nfl-extra-") as d:
        stage=Path(d)
        for year in range(2021,2027):
            for kind in ("team","snap","roster"):
                name=f"nfl-{kind}-{year}.csv"
                if year==2026:
                    url=extra_stats.nfl_url(year) if kind=="team" else participation.url(kind,year)
                    refresh.download(url,stage/name,65*1024**2)
                else:os.link(CACHE/name,stage/name)
        result=extra_stats.build("nfl",stage)
        part=participation.build(stage)
        for kind in ("team","snap","roster"):
            name=f"nfl-{kind}-2026.csv";os.replace(stage/name,CACHE/name)
        return {"team":result,"participation":part}
def main(scheduled=False,extra_only=False):
    now=datetime.datetime.now(datetime.timezone.utc)
    if scheduled and now.astimezone(ZoneInfo("America/Toronto")).hour!=6:return 0
    with (CACHE/".daily.lock").open("a") as lock:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:return 0
        statusfile=CACHE/"daily-status.json"
        try:status=json.loads(statusfile.read_text())
        except (ValueError,FileNotFoundError):status={}
        failed=False
        def record(name,action):
            nonlocal failed
            previous=status.get(name,{})
            try:
                result=action()
                status[name]={"status":"ok","last_success":datetime.datetime.now(datetime.timezone.utc).isoformat(),"details":result}
            except Exception as e:
                failed=True;status[name]={**previous,"status":"failed","error":type(e).__name__+": "+str(e)[:200]}
            status[name]["checked_at"]=now.isoformat()
            tmp=statusfile.with_suffix(".tmp");tmp.write_text(json.dumps(status,indent=2));tmp.replace(statusfile)
            print(name,json.dumps(status[name]),flush=True)
        if not extra_only:
            def base():
                rc=refresh.main(False)
                if rc:raise RuntimeError("one or more base feeds failed; see refresh-status.json")
                return "base feeds refreshed"
            record("base",base)
        def update_extra():
            # Do not attach new stats to an old schedule when base NFL refresh failed.
            base=json.loads((CACHE/"refresh-status.json").read_text())["nfl"]
            if base["status"]!="ok" or (not extra_only and datetime.datetime.fromisoformat(base["checked_at"])<now):raise RuntimeError("NFL base feed not healthy or not refreshed this run")
            with (CACHE/".refresh.lock").open("a") as inner:
                fcntl.flock(inner,fcntl.LOCK_EX);return nfl_extra()
        record("nfl_extra",update_extra)
        def update_injuries():
            with (CACHE/".refresh.lock").open("a") as inner:
                fcntl.flock(inner,fcntl.LOCK_EX);return availability.refresh_injuries()
        record("nfl_injuries",update_injuries)
        def update_pbp():
            # The current run must have a valid NFL schedule before accepting new plays.
            with (CACHE/".refresh.lock").open("a") as inner:
                fcntl.flock(inner,fcntl.LOCK_EX)
                base=json.loads((CACHE/"refresh-status.json").read_text())["nfl"]
                if base["status"]!="ok" or (not extra_only and datetime.datetime.fromisoformat(base["checked_at"])<now):
                    raise RuntimeError("NFL base feed not healthy or not refreshed this run")
                return pbp_refresh.stage_refresh()
        record("nfl_pbp",update_pbp)
        record("postgres",lambda: (postgres_import.main() or "published validated local snapshots"))
        if not extra_only:record("nba_luma",lambda:luma_sync.run())
        return int(failed)
if __name__=="__main__":
    import argparse
    p=argparse.ArgumentParser();p.add_argument("--scheduled",action="store_true");p.add_argument("--extra-only",action="store_true");a=p.parse_args()
    raise SystemExit(main(a.scheduled,a.extra_only))
