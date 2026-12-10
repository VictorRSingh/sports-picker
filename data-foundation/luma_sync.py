"""Publish validated NBA regular-season snapshots and backfill missing years."""
import argparse,datetime,fcntl,json,os,sqlite3
from pathlib import Path
import luma_nba,postgres_import
CACHE=luma_nba.CACHE
YEARS=range(2022,2028)
def snapshot(year):
    path=CACHE/f"nba-luma-{year}.sqlite"
    with sqlite3.connect(f"file:{path}?mode=ro",uri=True) as c:
        source=c.execute("SELECT coverage,expected_rows,warehouse_version FROM source").fetchone()
        n,g,first,last=c.execute("SELECT count(*),count(DISTINCT game_id),min(game_date),max(game_date) FROM player_game").fetchone()
        if not source or source[0]!="provider regular-season count matched" or n!=source[1] or c.execute("PRAGMA integrity_check").fetchone()[0]!="ok":raise ValueError("invalid full season snapshot")
        if year<2027 and g!=1230:raise ValueError("incomplete historical regular season")
        if not first or not last or not g:raise ValueError("empty season")
        if c.execute("SELECT count(*) FROM (SELECT game_id FROM player_game GROUP BY game_id HAVING count(DISTINCT team)<>2)").fetchone()[0]:raise ValueError("incomplete game team pair")
        return {"records":n,"games":g,"first":first,"last":last,"version":source[2]}
def current_freshness(info,today=None):
    """Calendar-age guard, not proof that all scheduled games are present."""
    from zoneinfo import ZoneInfo
    if today is None:today=datetime.datetime.now(ZoneInfo("America/Toronto")).date()
    age=(today-datetime.date.fromisoformat(info["last"])).days
    return {"age_days":age,"max_age_days":2,"status":"future_timestamp" if age<0 else "stale" if age>2 else "recent_unconfirmed"}
def publish(year):
    info=snapshot(year)
    prior=postgres_import.SOURCES
    try:
        postgres_import.SOURCES={f"nba_luma_{year}":(f"nba-luma-{year}.sqlite",luma_nba.CREDIT,"regular-season box scores; attribution required; provider terms apply")}
        postgres_import.main()
    finally:postgres_import.SOURCES=prior
    return info
def run(backfill=False,publish_only=False,historical_only=False,scheduled_backfill=False):
    with (CACHE/".luma-sync.lock").open("a") as lock:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:raise RuntimeError("NBA sync already running")
        statuspath=CACHE/"luma-status.json"
        try:status=json.loads(statuspath.read_text())
        except (OSError,ValueError):status={}
        years=[] if historical_only else [2027]
        if backfill or historical_only:years+=list(range(2026,2021,-1))
        if historical_only:
            years=[y for y in years if status.get(str(y),{}).get("status")!="ok" or not (CACHE/f"nba-luma-{y}.sqlite").is_file()]
        if not years:return status
        if scheduled_backfill:
            # At most one historical attempt per UTC day; never retry a 429 in a loop.
            marker=CACHE/"luma-backfill-day"
            day=datetime.datetime.now(datetime.timezone.utc).date().isoformat()
            if marker.exists() and marker.read_text().strip()==day:return status
            marker.write_text(day)
        
        for year in years:
            name=str(year)
            try:
                if not publish_only and (year==2027 or not (CACHE/f"nba-luma-{year}.sqlite").exists()):
                    luma_nba.keyed(year)
                info=publish(year)
                freshness=current_freshness(info) if year==2027 else None
                status[name]={"status":"ok" if freshness is None or freshness["status"]=="recent_unconfirmed" else "stale","last_success":datetime.datetime.now(datetime.timezone.utc).isoformat(),**info}
                if freshness is not None:status[name]["freshness"]=freshness
            except Exception as e:
                status[name]={**status.get(name,{}),"status":"failed","error_type":type(e).__name__,"http_status":getattr(e,"code",None)}
                raise
            finally:
                tmp=statuspath.with_suffix(".tmp")
                tmp.write_text(json.dumps(status,indent=2));tmp.replace(statuspath)
        return status
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--backfill",action="store_true");p.add_argument("--publish-only",action="store_true");p.add_argument("--historical-only",action="store_true");p.add_argument("--scheduled-backfill",action="store_true");a=p.parse_args()
    print(json.dumps(run(a.backfill,a.publish_only,a.historical_only,a.scheduled_backfill),indent=2))
