"""Private, append-only shadow experiment snapshots; never public forecasts."""
import argparse, datetime, json, os, tempfile
from pathlib import Path
from evidence_ledger import canonical, digest, now, timestamp, catalog
from probability_experiment import MODEL, current
from app_projection import ROOT
from selection_ledger import verify_quote
from research_refresh import validate

ARCHIVE = ROOT.parent / "prospective-shadow"
PROTOCOL = {"version":1,"model":MODEL,"baseline":"expanding smoothed frequency",
            "candidate":"equal expanding/recent blend","max_quote_age_minutes":60,
            "scope":"half-point lines, conditional on observed participation",
            "independent_validation":False,"prediction_display_allowed":False}

def freeze(report, odds, source_catalog, clock):
    quotes={}
    for feed in odds["feeds"]:
        for q in feed["rows"]:
            verify_quote(q)
            if q["quote_id"] in quotes: raise ValueError("duplicate quote ID")
            quotes[q["quote_id"]]=q
    records=[]; excluded=[]; seen=set()
    for row in report["estimates"]:
        key=tuple(row[k] for k in ("league","event_id","player_id","metric","line"))
        if key in seen: raise ValueError("duplicate market")
        seen.add(key)
        reason=None; eligible=[]
        if float(row["line"])%1 != .5: reason="integer_line_excluded"
        else:
            for qid in row["quote_ids"]:
                q=quotes[qid]
                if ({"basketball_nba":"NBA","football_nfl":"NFL"}[q["sport"]],q["event_id"],q["player_id"],q["metric"],q["line"])!=key:
                    raise ValueError("quote identity mismatch")
                fetched=timestamp(q["fetched_at"])
                if q["live"] is False and datetime.timedelta(0)<=clock-fetched<=datetime.timedelta(minutes=60) and clock<timestamp(q["commence_time"]):
                    eligible.append(q)
            if not eligible: reason="no_recent_provider_pregame_quote"
        if reason: excluded.append({"key":list(key),"reason":reason});continue
        estimate=row["estimate"]
        for name in ("baseline","experimental"):
            p=estimate[name]
            if set(p)!={"over","under","equal"} or any(type(v) not in (int,float) or not 0<=v<=1 for v in p.values()) or abs(sum(p.values())-1)>1e-9 or p["equal"]!=0:
                raise ValueError("invalid probability distribution")
        records.append({"key":list(key),"quotes":eligible,"estimate":estimate,"roster_state":row["roster_state"],"independent_start_verified":False,"outcome":None})
    return {"protocol":PROTOCOL,"captured_at":clock.isoformat(),"projection_sha256":report["projection_sha256"],
            "source_catalog":source_catalog,"records":records,"excluded":excluded,"model_exclusions":report["excluded"]}

def persist(payload,root=ARCHIVE):
    root.mkdir(mode=0o700,parents=False,exist_ok=True)
    if root.is_symlink() or not root.is_dir() or root.stat().st_mode&0o077: raise ValueError("private archive required")
    data=canonical(payload); target=root/(digest(payload)+".json")
    fd,tmp=tempfile.mkstemp(dir=root)
    try:
        with os.fdopen(fd,"wb") as f:
            f.write(data);f.flush();os.fsync(f.fileno())
        try: os.link(tmp,target)
        except FileExistsError:
            if target.is_symlink() or target.read_bytes()!=data: raise ValueError("archive conflict")
    finally: os.unlink(tmp)
    return target

def capture():
    before=catalog(); report=current()
    odds=json.loads((ROOT/"odds.json").read_text())
    if validate(ROOT)!=report["projection_sha256"] or catalog()!=before: raise ValueError("sources changed during capture")
    return freeze(report,odds,before,now())

if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument("--record",action="store_true");args=parser.parse_args()
    payload=capture()
    print(json.dumps({"records":len(payload["records"]),"excluded":len(payload["excluded"]),"model_exclusions":payload["model_exclusions"],"validation_ready":False,"archive":str(persist(payload)) if args.record else None},indent=2))
