"""Owner-run read-only snapshot of today's descriptive player research.
No provider requests, model changes, live forecast probabilities or wagers.
"""
import datetime,json,os,tempfile
from pathlib import Path
from zoneinfo import ZoneInfo
from app_projection import reader
from matchup_evidence import report,SPORTS,CACHE

def save(path,obj):
    with tempfile.NamedTemporaryFile(mode="w",dir=path.parent,delete=False,encoding="utf-8") as f:
        tmp=Path(f.name)
        try:
            json.dump(obj,f,allow_nan=False,separators=(",",":"))
            f.flush()
            os.fsync(f.fileno())
            os.replace(tmp,path)
        finally:
            tmp.unlink(missing_ok=True)

def stats(d):
    return {k:round(d[k],2) if isinstance(d[k],float) else d[k] for k in ("n","mean","median","p25","p75","min","max")}

def main():
    now=datetime.datetime.now(datetime.timezone.utc)
    day=now.astimezone(ZoneInfo("America/Toronto")).date().isoformat()
    index={"date":day,"generated_at":now.isoformat(),"scope":"Observed history only. Saved lineup may be stale; verify actual start, availability and quoted line independently.","events":[],"errors":[]}
    for league,sport in SPORTS.items():
        try:
            ids=reader(f"SELECT coalesce(json_agg(event_id ORDER BY event_id),'[]') FROM (SELECT DISTINCT event_id FROM propline_{sport}_lineups.records WHERE metrics->>'game_date'='{day}') r")
            if len(ids)>30:raise ValueError("unexpected event count")
        except Exception as exc:
            index["errors"].append({"league":league,"error":type(exc).__name__});continue
        for eid in ids:
            try:
                r=report(league,eid,reader=reader)
                if r["game_date"]!=day:raise ValueError("date mismatch")
                players=[]
                for p in r["players"]:
                    if p["research_state"]!="descriptive_only":continue
                    metrics={m:{"season":stats(v["season"]),"last5":stats(v["last_five_appearances"]),"prior10":stats(v["preceding_ten_appearances"])} for m,v in p["performance"].items() if v["season"]["n"]}
                    players.append({"name":p["provider_name"],"team":p["team"],"position":p["position"],"role":p["source_role"],"lineup_status":p["source_lineup_status"],"injuries":p["injury_reports"],"metrics":metrics})
                fname=f"today-research-{day}-{league}-{eid}.json"
                item={"league":league,"date":day,"event_id":eid,"teams":r["teams"],"lineup_freshness":r["lineup_freshness"],"injury_freshness":r["injury_freshness"],"coverage":r["coverage"],"players":players}
                save(CACHE/fname,item)
                index["events"].append({"league":league,"event_id":eid,"teams":r["teams"],"players":len(players),"file":fname,"lineup_freshness":r["lineup_freshness"]})
            except Exception as exc:
                index["errors"].append({"league":league,"event_id":eid,"error":type(exc).__name__})
    save(CACHE/"today-research-index.json",index)
    print(json.dumps(index,indent=2))
if __name__=="__main__":main()
