"""Read-only CP5 cohort audit; frozen forecasts untouched, no network or public writes."""
import collections,csv,datetime,gzip,hashlib,json,math,re,sqlite3
from pathlib import Path
from cp5_shadow import ROOT,CACHE,PROTOCOL,checked,private_root,immutable,ZONE
from evidence_ledger import now,timestamp
from research_backtest import scores
from calibrated_training_v2 import clustered_interval
from propline_sync import save

STATUS=CACHE/"cp5-audit-status.json"
CANDIDATE=PROTOCOL["candidate"]
def int_value(v):
    try:
        x=float(v)
        return int(x) if math.isfinite(x) and x.is_integer() else None
    except (TypeError,ValueError):return None

def play_time(value,scheduled):
    # nflfastR time_of_day is UTC; handle midnight rollover against schedule.
    if not isinstance(value,str) or not re.fullmatch(r"[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,6})?",value):return None
    try:t=datetime.time.fromisoformat(value)
    except ValueError:return None
    start=timestamp(scheduled)
    options=[datetime.datetime.combine(start.date()+datetime.timedelta(days=d),t,datetime.timezone.utc) for d in (-1,0,1)]
    near=[v for v in options if -3600<=(v-start).total_seconds()<=10800]
    return near[0] if len(near)==1 else None

def inspect_pbp(path,events,finals):
    found=collections.defaultdict(list);ends=collections.defaultdict(list);bad=set()
    if not path.exists():return {},{"state":"source_missing"}
    with path.open("rb") as f:source_hash=hashlib.file_digest(f,"sha256").hexdigest()
    required={"game_id","play_id","game_date","home_team","away_team","qtr","game_seconds_remaining","play_type","time_of_day","desc","total_home_score","total_away_score"}
    with gzip.open(path,"rt",encoding="utf-8-sig",newline="") as f:
        reader=csv.DictReader(f)
        if not required.issubset(reader.fieldnames or []):
            return {},{"state":"required_fields_missing","missing":sorted(required-set(reader.fieldnames or [])),"sha256":source_hash}
        for r in reader:
            gid=r["game_id"]
            if gid not in events:continue
            e=events[gid]
            if r["game_date"]!=e["game_date"] or {r["home_team"],r["away_team"]}!={e["team"],e["opponent"]}:
                bad.add(gid);continue
            if int_value(r["qtr"])==1 and int_value(r["game_seconds_remaining"])==3600 and r["play_type"]=="kickoff":
                found[gid].append((int_value(r["play_id"]),r["time_of_day"]))
            if r["desc"].strip().upper() in ("END GAME","END OF GAME"):
                ends[gid].append((r["home_team"],r["away_team"],int_value(r["total_home_score"]),int_value(r["total_away_score"])))
    result={}
    for gid,e in events.items():
        item={"timing":"opening_kickoff_unavailable","score_crosscheck":"unavailable","independent_source":False}
        if gid in bad:item["timing"]="source_identity_conflict";result[gid]=item;continue
        candidates=found[gid]
        if candidates and all(i is not None for i,_ in candidates) and len({i for i,_ in candidates})==len(candidates):
            play_id,raw=min(candidates,key=lambda x:x[0])
            actual=play_time(raw,e["scheduled_at"])
            if actual is not None:
                item.update(timing="opening_kickoff_observed",opening_kickoff_utc=actual.isoformat(),play_id=play_id)
        terminal=ends[gid];final=finals.get(gid)
        if final and terminal:
            if len(set(terminal))==1 and terminal[0]==final and None not in final:item["score_crosscheck"]="agrees_with_core"
            else:item["score_crosscheck"]="conflict"
        result[gid]=item
    return result,{"state":"read","sha256":source_hash,"events_requested":len(events),"source":"saved nflverse raw play-by-play; same source family as core NFL statistics"}

def read_finals(path,events):
    if not path.exists() or not events:return {}
    with sqlite3.connect(f"file:{path}?mode=ro",uri=True) as c:
        return {r[0]:tuple(r[1:]) for r in c.execute("SELECT game_id,home,away,home_score,away_score FROM games WHERE league='NFL' AND season=2026") if r[0] in events and r[3] is not None and r[4] is not None}

def collect(root,clock):
    marker=json.loads((root/"frozen.json").read_text())
    if not re.fullmatch(r"model-[0-9a-f]{64}\.json",marker["model"]):raise ValueError("invalid model reference")
    model=checked(root/marker["model"],"model")
    if model["protocol"]!=PROTOCOL:raise ValueError("protocol changed")
    captures={};events={};exclusions=collections.Counter();days={}
    for path in sorted(root.glob("capture-*.json")):
        cap=checked(path,"capture")
        if cap["protocol"]!=PROTOCOL or cap["model"]!=marker["model"]:raise ValueError("capture model mismatch")
        if cap["game_date"] in days:raise ValueError("duplicate capture day")
        days[cap["game_date"]]=len(cap["records"])
        exclusions.update(cap["excluded"])
        for r in cap["records"]:
            key=(r["league"],r["game_id"],r["player_id"],r["metric"])
            if key in captures:raise ValueError("duplicate target")
            if not timestamp(cap["captured_at"])<timestamp(r["scheduled_at"]):raise ValueError("late capture")
            if not all(type(p) in (int,float) and 0<=p<=1 for p in r["predictions"].values()):raise ValueError("bad probability")
            captures[key]=(r,cap["captured_at"],path.name)
            if r["league"]=="NFL":
                prev=events.setdefault(r["game_id"],r)
                if prev["scheduled_at"]!=r["scheduled_at"] or prev["game_date"]!=r["game_date"] or {prev["team"],prev["opponent"]}!={r["team"],r["opponent"]}:raise ValueError("game metadata conflict")
    latest=None
    for path in root.glob("evaluation-*.json"):
        ev=checked(path,"evaluation")
        if ev["model"]!=marker["model"]:raise ValueError("evaluation model mismatch")
        if latest is None or timestamp(ev["checked_at"])>timestamp(latest["checked_at"]):latest=ev
    outcomes={}
    if latest:
        for o in latest["records"]:
            key=tuple(o["key"])
            if key in outcomes or key not in captures:raise ValueError("unknown or duplicate outcome")
            r,cap_time,path=captures[key]
            if o["capture"]!=path or o["captured_at"]!=cap_time or o["line"]!=r["line"]:raise ValueError("outcome metadata conflict")
            if o["state"]=="shadow_scored" and (type(o.get("outcome")) is not int or o["outcome"]!=int(o["observed_value"]>r["line"])):raise ValueError("outcome inconsistent")
            outcomes[key]=o
    return marker,captures,events,exclusions,days,outcomes,latest

def summarize(captures,outcomes,timing,clock):
    by=collections.defaultdict(list)
    for key,(r,cap_time,path) in captures.items():
        o=outcomes.get(key,{})
        state=o.get("state","awaiting_game" if timestamp(r["scheduled_at"])>clock else "awaiting_reconciliation")
        evidence=timing.get(r["game_id"],{}) if r["league"]=="NFL" else {}
        kickoff=evidence.get("opening_kickoff_utc")
        time_state="before_recorded_opening_kickoff" if kickoff and timestamp(cap_time)<timestamp(kickoff) else "timing_conflict" if kickoff else "timing_unverified"
        # Keep disputed records in the denominator, never in diagnostic scores.
        if time_state=="timing_conflict" or evidence.get("score_crosscheck")=="conflict":state="evidence_conflict"
        by[(r["league"],r["metric"])].append((r,o,state,time_state,evidence))
    tasks=[]
    for (league,metric),rows in sorted(by.items()):
        states=collections.Counter(r[2] for r in rows)
        evaluated=[(r,o) for r,o,s,t,e in rows if s=="shadow_scored"]
        primary=[(r["game_id"],o["outcome"],r["predictions"]["baseline"],r["predictions"][CANDIDATE]) for r,o in evaluated]
        preds={k:scores([(r["predictions"][k],o["outcome"]) for r,o in evaluated if k in r["predictions"]]) for k in ("baseline",CANDIDATE,"boosted","boosted_platt")}
        tasks.append({"league":league,"metric":metric,"enrolled":len(rows),"distinct_games":len({r[0]["game_id"] for r in rows}),"states":dict(states),
                      "scored":len(evaluated),"scored_games":len({r["game_id"] for r,o in evaluated}),"timing":dict(collections.Counter(r[3] for r in rows)),
                      "scores":preds,"paired_brier_interval":clustered_interval(primary),
                      "validation_eligible":False})
    return tasks

def run(root=ROOT,cache=CACHE,clock=None):
    clock=clock or now();private_root(root)
    marker,captures,events,exclusions,days,outcomes,latest=collect(root,clock)
    finals=read_finals(cache/"pilot.sqlite",events)
    timing,source=inspect_pbp(cache/"nfl-pbp-2026.csv.gz",events,finals)
    tasks=summarize(captures,outcomes,timing,clock)
    report={"checked_at":clock.isoformat(),"model":marker["model"],"status":"ok","scope":"private diagnostic audit; not independent validation",
        "enrolled":len(captures),"days_captured":days,"distinct_games":len({(k[0],k[1]) for k in captures}),
        "last_reconciliation":latest["checked_at"] if latest else None,"exclusions":dict(exclusions),"tasks":tasks,
        "nfl_timing_source":source,"nfl_game_evidence":timing,"api_requests":0,"prediction_display_allowed":False,
        "validation_eligible":False,"blockers":["Independent actual-start and final source evidence not established","Synthetic thresholds only; conditional on participation","Future holdout incomplete; repeated-player dependence remains"]}
    path=immutable(root,"audit",report)
    summary={k:v for k,v in report.items() if k not in ("nfl_game_evidence",)}
    summary["archive"]=path.name
    save(cache/"cp5-audit-status.json",summary)
    return summary
if __name__=="__main__":
    print(json.dumps(run(),indent=2))
