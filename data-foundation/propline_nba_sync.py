"""Incremental NBA ingestion with strict shared quota and a 20-request run cap."""
import argparse,datetime,fcntl,json,os,shutil,sqlite3,subprocess,tempfile,time
from pathlib import Path
import propline_sync as pl
import postgres_import as pg
from propline_nba_backfill import CUTOFF,SPORT,ZONE,event_date,select_events,rows,TEAMS
from coverage_audit import query
from luma_sync import current_freshness
CACHE=pl.CACHE
DB="propline-nba-current.sqlite"
SCHEMA="nba_propline_current"
STATUS="propline-nba-sync-status.json"
MARKER=".propline-nba-active"
SQL=Path(__file__).with_name("propline_nba_view.sql")
RUN_CAP=20
def active():return (CACHE/MARKER).is_file()
def validate(db):
    with sqlite3.connect(f"file:{db}?mode=ro",uri=True) as c:
        if c.execute("PRAGMA integrity_check").fetchone()[0]!="ok":raise ValueError("invalid snapshot")
        n,first,last=c.execute("SELECT count(*),min(game_date),max(game_date) FROM events").fetchone()
        count=c.execute("SELECT count(*) FROM player_game").fetchone()[0]
        source=c.execute("SELECT archive_cutoff,expected_games FROM source").fetchone()
        if not n or not count or source!=(str(CUTOFF),n) or first<=str(CUTOFF):raise ValueError("invalid boundary or counts")
        if c.execute("SELECT count(*) FROM player_game p LEFT JOIN events e USING(game_id) WHERE e.game_id IS NULL OR p.game_date<>e.game_date OR p.season<>2027").fetchone()[0]:raise ValueError("orphan or wrong season")
        if c.execute("SELECT count(*) FROM events e WHERE (SELECT count(DISTINCT p.team) FROM player_game p WHERE p.game_id=e.game_id)<>2").fetchone()[0]:raise ValueError("incomplete event")
        return {"games":n,"player_games":count,"first":first,"last":last}
def publish(db):
    info=validate(db)
    old=pg.SOURCES
    try:
        pg.SOURCES={SCHEMA:(db.name,"PropLine API","private research; no raw redistribution; post-cutoff final games")}
        pg.main()
    finally:pg.SOURCES=old
    with SQL.open("rb") as f:
        subprocess.run(["docker","exec","-i","sports-data-db","psql","-X","-v","ON_ERROR_STOP=1","-U","sports_owner","-d","sports_data"],stdin=f,check=True,timeout=90)
    check=query("SELECT row_to_json(r) FROM (SELECT count(*) FILTER(WHERE game_id LIKE 'pl-%') AS propline_rows,max(game_date) FILTER(WHERE game_id LIKE 'pl-%') AS latest,count(*) FILTER(WHERE game_id LIKE 'pl-%' AND identity_status IN ('unresolved','name_conflict')) AS unresolved FROM sports_research.nba_games) r")
    if check["propline_rows"]!=info["player_games"] or check["latest"]!=info["last"]:raise ValueError("research view verification failed")
    return {**info,"research_view":check,"freshness":current_freshness(info)}
def init():
    source=CACHE/"propline-nba-staged.sqlite";dest=CACHE/DB
    report=pl.read(CACHE/"propline-nba-backfill-status.json",{})
    info=validate(source)
    if report.get("status")!="staged" or info["games"]!=report.get("validated_games") or info["player_games"]!=report.get("player_games") or info["last"]!=report.get("latest_game"):raise ValueError("staged report mismatch")
    if not dest.exists():
        with tempfile.TemporaryDirectory(dir=CACHE) as d:
            stage=Path(d)/DB;shutil.copyfile(source,stage);os.replace(stage,dest)
    result=publish(dest)
    state="ok" if result["freshness"]["status"]=="recent_unconfirmed" else "stale"
    report={**result,"status":state,"checked_at":pl.now().isoformat(),"api_attempts":0,"coverage":"provider-listed games; not independent schedule verification"}
    pl.save(CACHE/STATUS,report)
    if state=="ok":pl.save(CACHE/MARKER,{"activated_at":pl.now().isoformat(),"cutoff":str(CUTOFF)})
    return report
def fetch_recent():
    dest=CACHE/DB;info=validate(dest)
    today=pl.now().astimezone(ZONE).date()
    previous=pl.read(CACHE/STATUS,{})
    if not CUTOFF<today<=datetime.date(2027,6,30):raise ValueError("season rollover requires review")
    # A long outage is not safe to recover from a rolling score window alone.
    last=datetime.date.fromisoformat(info["last"])
    if (today-last).days>7:raise ValueError("coverage gap exceeds safe rolling window; manual review")
    if not pl.KEY.is_file() or pl.KEY.stat().st_mode&0o077:raise ValueError("private key required")
    key=pl.KEY.read_text().strip()
    if not key:raise ValueError("empty key")
    day=pl.now().date().isoformat();path=CACHE/"propline-quota.json";q=pl.read(path,pl.ledger(day))
    if q.get("day")!=day:
        previous_block=q.get("blocked_until",0);q=pl.ledger(day);q["blocked_until"]=previous_block
    # Cap NBA requests across repeated invocations on the same UTC day.
    budgetpath=CACHE/"propline-nba-budget.json";budget=pl.read(budgetpath,{})
    if budget.get("day")!=day:budget={"day":day,"attempts":0}
    initial=budget["attempts"]
    def fetch(endpoint):
        if budget["attempts"]>=RUN_CAP or not pl.permitted(q):raise RuntimeError("NBA budget or shared quota exhausted")
        budget["attempts"]+=1;pl.save(budgetpath,budget)
        return pl.fetch(SPORT,endpoint,q,key,path)
    errors=[]
    with tempfile.TemporaryDirectory(dir=CACHE) as d:
        stage=Path(d)/DB;shutil.copyfile(dest,stage)
        with sqlite3.connect(stage) as c:
            known={r[0]:r[1:] for r in c.execute("SELECT game_id,game_date,home,away,home_score,away_score FROM events")}
            raw_scores=fetch("scores?days_from=8")
            events=select_events(raw_scores,CUTOFF,today)
            # Reuse the existing request for CP5 schedule evidence. No new API calls.
            schedule=[]
            for e in raw_scores:
                if e.get("sport_key")==SPORT and e.get("status")!="final":
                    try:
                        schedule.append({"id":str(e["id"]),"game_date":str(event_date(e)),"commence_time":e["commence_time"],"home":TEAMS[e["home_team"]],"away":TEAMS[e["away_team"]],"status":e.get("status")})
                    except (KeyError,ValueError,TypeError):continue
            pl.save(CACHE/"propline-nba-schedule.json",{"fetched_at":pl.now().isoformat(),"events":schedule})
            needed=[]
            for e in events:
                gid="pl-"+str(e["id"])
                metadata=(str(event_date(e)),TEAMS[e["home_team"]],TEAMS[e["away_team"]],e["home_score"],e["away_score"])
                if known.get(gid)!=metadata:needed.append((e,gid,metadata))
            # Oldest missing games first. Cached validated responses cost zero requests.
            for e,gid,metadata in needed:
                cache=CACHE/("propline-nba-probe-event-"+str(e["id"])+".json")
                try:
                    result=None
                    if cache.exists():
                        try:result=rows(e,pl.read(cache,None))
                        except (ValueError,KeyError,TypeError):pass
                    if result is None:
                        time.sleep(.5);raw=fetch("events/"+str(e["id"])+"/stats");result=rows(e,raw);pl.save(cache,raw)
                    c.execute("DELETE FROM player_game WHERE game_id=?",(gid,))
                    c.executemany("INSERT INTO player_game VALUES(?,?,?,?,?,?,?,?,?)",result)
                    c.execute("INSERT OR REPLACE INTO events VALUES(?,?,?,?,?,?)",(gid,*metadata))
                except Exception as exc:
                    errors.append({"event_id":gid,"type":type(exc).__name__,"http_status":getattr(exc,"code",None)})
                    if isinstance(exc,RuntimeError) or getattr(exc,"code",None) in (401,403,429):break
            count=c.execute("SELECT count(*) FROM events").fetchone()[0]
            c.execute("UPDATE source SET expected_games=?,fetched_at=?",(count,pl.now().isoformat()))
        validate(stage);os.replace(stage,dest)
    result=publish(dest)
    status="ok" if events and not errors and result["freshness"]["status"]=="recent_unconfirmed" else "stale"
    return {**result,"status":status,"checked_at":pl.now().isoformat(),"listed_recent_games":len(events),"missing_or_changed":len(needed),"errors":errors,"api_attempts":budget["attempts"]-initial,"nba_daily_attempts":budget["attempts"],"nba_daily_cap":RUN_CAP,"provider_remaining":q.get("provider_remaining"),"coverage":"provider-listed games; unchanged scores do not prove unchanged individual statistics"}
def run(activate=False):
    with (CACHE/".propline.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        try:
            if activate:result=init()
            elif active():result=fetch_recent()
            else:raise ValueError("activation required")
        except Exception as exc:
            result={**pl.read(CACHE/STATUS,{}),"status":"failed","checked_at":pl.now().isoformat(),"error_type":type(exc).__name__,"reason":str(exc)[:180] if isinstance(exc,ValueError) else None}
        pl.save(CACHE/STATUS,result)
        return result
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--activate",action="store_true");a=p.parse_args()
    result=run(a.activate);print(json.dumps(result,indent=2));raise SystemExit(result["status"]!="ok")
