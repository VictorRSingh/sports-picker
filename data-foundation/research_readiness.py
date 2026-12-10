"""Read-only research readiness, based on source data dates, not import times."""
import datetime,json
from pathlib import Path
from coverage_audit import audit,query
CACHE=Path(__file__).resolve().parent/"cache"
def report():
    result=audit()
    result["research"]={}
    for league in ("nfl","nba"):
        result["research"][league]=query(f"""SELECT row_to_json(r) FROM (SELECT count(*) AS rows,count(*) FILTER(WHERE participation='observed') AS observed,count(*) FILTER(WHERE participation='unknown') AS unknown_participation,count(*) FILTER(WHERE identity_status IN ('unresolved','name_conflict')) AS identity_uncertain,max(game_date) AS latest_game FROM sports_research.{league}_games) r""")
        result["research"][league]["scope"]="historical descriptive research only"
    for league in ("nhl","mlb"):
        result["research"][league]={"scope":"disabled: incomplete current individual game logs"}
    now=datetime.datetime.now(datetime.timezone.utc)
    for feed in result["availability"].values():
        dt=datetime.datetime.fromisoformat(feed["fetched_at"])
        age=(now-dt).total_seconds()/60
        feed["age_minutes"]=round(age,1)
        feed["freshness"]="future_timestamp" if age<0 else "stale" if age>60 else "recent_fetch_unconfirmed"
    from luma_sync import current_freshness
    for season in result["nba"]:
        if season["season"]==2027 and season.get("last"):
            season["freshness"]=current_freshness(season)
    from propline_nba_sync import active
    if active():
        result["research"]["nba"]["primary_current_provider"]="PropLine API"
        result["research"]["nba"]["freshness"]=current_freshness({"last":result["research"]["nba"]["latest_game"]})
        result["research"]["nba"]["archive_cutoff"]="2026-11-29"
    result["limitations"]=["No live betting or calibrated probabilities","Historical point-in-time injury snapshots unavailable","Off-device backup not verified","Recent source timestamps do not prove complete game or lineup coverage"]
    missing=[s["season"] for s in result["nba"] if s["status"]=="missing"]
    if missing:result["limitations"].append("NBA missing seasons: "+", ".join(map(str,missing)))
    return result
def publish():
    result=report()
    p=CACHE/"research-readiness.json";tmp=p.with_suffix(".tmp")
    tmp.write_text(json.dumps(result,indent=2));tmp.replace(p)
    return result
if __name__=="__main__":
    print(json.dumps(publish()["research"],indent=2))
