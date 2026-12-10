"""CP5 private prospective synthetic-threshold research. No network, odds, or public predictions."""
import argparse,collections,csv,datetime,fcntl,hashlib,json,math,os,re,tempfile
from pathlib import Path
from zoneinfo import ZoneInfo
import calibrated_training as v1
import calibrated_training_v2 as v2
from coverage_audit import query
from evidence_ledger import catalog,now,timestamp
from matchup_evidence import SPORTS,stable_id,snapshot,parse_event,exact_crosswalk,nfl_crosswalk,NFL_METRICS
from research_backtest import scores
from propline_sync import save,read

CACHE=v1.CACHE
ROOT=CACHE/"cp5-shadow"
ZONE=ZoneInfo("America/Toronto")
PROTOCOL={"version":1,"start_date":"2026-12-06","end_exclusive":"2027-01-11",
 "candidate":"logistic_platt","comparison":"raw smoothed blend baseline","secondary":"raw and Platt boosted",
 "threshold":"floor of prior median + 0.5","scope":"conditional on observed participation; synthetic thresholds; no odds",
 "min_lineup_freshness_minutes":120,"schedule_margin_minutes":30,
 "validation_eligible":False,"prediction_display_allowed":False}
STATUS=CACHE/"cp5-shadow-status.json"
def canonical(d):return json.dumps(d,sort_keys=True,separators=(",",":"),allow_nan=False).encode()
def digest(d):return hashlib.sha256(canonical(d)).hexdigest()
def code_hashes():
    return {n:hashlib.sha256((CACHE.parent/n).read_bytes()).hexdigest() for n in ("calibrated_training.py","calibrated_training_v2.py","cp5_shadow.py")}
def private_root(root):
    root.mkdir(mode=0o700,exist_ok=True)
    if root.is_symlink() or root.stat().st_mode&0o077:raise ValueError("private archive required")
def immutable(root,kind,payload):
    data=canonical(payload);target=root/(kind+"-"+hashlib.sha256(data).hexdigest()+".json")
    fd,tmp=tempfile.mkstemp(dir=root)
    try:
        with os.fdopen(fd,"wb") as f:f.write(data);f.flush();os.fsync(f.fileno())
        try:os.link(tmp,target)
        except FileExistsError:
            if target.is_symlink() or target.read_bytes()!=data:raise ValueError("archive conflict")
    finally:os.unlink(tmp)
    return target
def checked(path,kind):
    if path.is_symlink() or not path.is_file():raise ValueError("invalid archive")
    data=path.read_bytes()
    if path.name!=kind+"-"+hashlib.sha256(data).hexdigest()+".json":raise ValueError("archive digest mismatch")
    return json.loads(data)
def freeze(root):
    p=root/"frozen.json"
    if p.exists():
        if p.is_symlink():raise ValueError("invalid frozen marker")
        marker=json.loads(p.read_text());model=checked(root/marker["model"],"model")
        if model["protocol"]!=PROTOCOL or model["code_sha256"]!=code_hashes():raise ValueError("frozen protocol or code changed")
        return marker,model
    report=json.loads((CACHE/"calibrated-training-v2.json").read_text())
    if report["model"]!=v2.MODEL or tuple(report["features"])!=v1.FEATURES or report["prediction_display_allowed"] is not False:raise ValueError("unexpected training report")
    if timestamp(report["created_at"])>now():raise ValueError("future model")
    models={}
    for league,tasks in v1.TASKS.items():
        models[league]={}
        for metric in tasks:
            task=report["leagues"][league]["tasks"][metric]
            if task["status"]!="retrospective_evaluated" or task["calibration_maps"].get("logistic") is None:raise ValueError("unavailable frozen candidate")
            models[league][metric]={k:task[k] for k in ("logistic_model","boosted_model","calibration_maps")}
    model={"protocol":PROTOCOL,"frozen_at":now().isoformat(),"training_report_sha256":digest(report),"code_sha256":code_hashes(),"models":models}
    path=immutable(root,"model",model)
    marker={"model":path.name,"frozen_at":model["frozen_at"]}
    save(p,marker);return marker,model

def normalize_nfl_team(s):
    return {"JAC":"JAX","WSH":"WAS","LA":"LAR"}.get(s,s)
def schedule_nfl(path,day):
    with path.open(newline="",encoding="utf-8-sig") as f:
        records=[]
        for r in csv.DictReader(f):
            if r.get("gameday")!=day or r.get("season")!="2026":continue
            if r.get("home_score") not in ("",None) or r.get("away_score") not in ("",None):continue
            try:start=datetime.datetime.fromisoformat(day+"T"+r["gametime"]).replace(tzinfo=ZONE)
            except (ValueError,KeyError,TypeError):continue
            if not stable_id(r.get("game_id")):continue
            records.append({"game_id":r["game_id"],"home":r["home_team"],"away":r["away_team"],"scheduled_at":start.isoformat(),"source":"nflverse schedule CSV; scheduled, not actual start"})
    return records
def schedule_nba(cache,day,clock):
    d=read(cache/"propline-nba-schedule.json",{})
    if not d.get("fetched_at") or not datetime.timedelta(0)<=clock-timestamp(d["fetched_at"])<=datetime.timedelta(hours=24):return {}
    out=collections.defaultdict(list)
    for e in d["events"]:
        if e["game_date"]==day and e.get("status") in ("scheduled","upcoming","pregame","not_started","pre_game"):
            out[e["id"]].append(e)
    return {eid:entries[0] for eid,entries in out.items() if len(entries)==1}

def source_cohort(day,clock):
    entries=[];excluded=collections.Counter()
    nba_schedule=schedule_nba(CACHE,day,clock)
    nfl_schedule=schedule_nfl(CACHE/"nfl-games.csv",day)
    nba_ids=exact_crosswalk(query("SELECT coalesce(json_agg(json_build_array(player_id,metrics->>'nba_person_id')),'[]') FROM propline_basketball_nba_players_ids.records"))
    nfl_ids=nfl_crosswalk(CACHE/"nfl-roster-2026.csv")
    for league,sport in SPORTS.items():
        ids=query(f"SELECT coalesce(json_agg(event_id ORDER BY event_id),'[]') FROM (SELECT DISTINCT event_id FROM propline_{sport}_lineups.records WHERE metrics->>'game_date'='{day}') r")
        if len(ids)>100:raise ValueError("too many events")
        for eid in ids:
            s=snapshot(league,eid)
            date,teams=parse_event(s)
            age=clock-timestamp(s["source"]["fetched_at"])
            if date!=day or not datetime.timedelta(0)<=age<=datetime.timedelta(minutes=PROTOCOL["min_lineup_freshness_minutes"]):
                excluded[league+":stale_lineup"]+=len(s["players"]);continue
            schedule=None
            if league=="NBA":
                e=nba_schedule.get(eid)
                if e and set(teams)=={e["home"],e["away"]}:
                    schedule={"game_id":"pl-"+eid,"scheduled_at":e["commence_time"],"source":"PropLine scores; scheduled, not actual start"}
            else:
                pair={normalize_nfl_team(t) for t in teams}
                matches=[r for r in nfl_schedule if {normalize_nfl_team(r["home"]),normalize_nfl_team(r["away"])}==pair]
                if len(matches)==1:schedule=matches[0]
            if not schedule:
                excluded[league+":schedule_missing"]+=len(s["players"]);continue
            start=timestamp(schedule["scheduled_at"])
            if not clock+datetime.timedelta(minutes=PROTOCOL["schedule_margin_minutes"])<start:
                excluded[league+":late_capture"]+=len(s["players"]);continue
            mapping=nba_ids if league=="NBA" else nfl_ids
            for player in s["players"]:
                pid=mapping.get(player["player_id"])
                if not pid:excluded[league+":identity_unresolved"]+=1;continue
                team=player["team"];opp=next(t for t in teams if t!=team)
                if league=="NFL":
                    team,opp=(schedule["home"],schedule["away"]) if normalize_nfl_team(team)==normalize_nfl_team(schedule["home"]) else (schedule["away"],schedule["home"])
                metric_names=set(v1.TASKS[league]) if league=="NBA" else set(NFL_METRICS.get(player["metrics"].get("position"),()))&set(v1.TASKS[league])
                if not metric_names:excluded[league+":unsupported_position"]+=1;continue
                entries.append({"league":league,"event_id":eid,"game_id":schedule["game_id"],"game_date":day,"scheduled_at":schedule["scheduled_at"],
                    "schedule_source":schedule["source"],"player_id":pid,"provider_player_id":player["player_id"],"team":team,"opponent":opp,
                    "role":player.get("role"),"lineup_status":player.get("status"),"lineup_fetched_at":s["source"]["fetched_at"],
                    "metrics":sorted(metric_names)})
    return entries,dict(excluded)

def forecasts(rows,targets,league,day,models):
    result=[];excluded=collections.Counter()
    counts=collections.Counter(t["player_id"] for t in targets)
    targets=[t for t in targets if counts[t["player_id"]]==1]
    excluded["ambiguous_target_player"]=sum(n for n in counts.values() if n>1)
    if any(r["game_date"]>=day for r in rows):raise ValueError("forecast history cutoff violated")
    season=int(day[:4])+(int(day[5:7])>=7) if league=="NBA" else int(day[:4])-(int(day[5:7])<=2)
    tomorrow=(datetime.date.fromisoformat(day)+datetime.timedelta(days=1)).isoformat()
    split=(day,day,day,tomorrow)
    for metric,opp in v1.TASKS[league].items():
        cohort=[t for t in targets if metric in t["metrics"]]
        if not cohort:continue
        lookup={(t["game_id"],t["player_id"],t["team"]):t for t in cohort}
        target_rows=[{"season":season,"game_date":day,"game_id":t["game_id"],"player_id":t["player_id"],"team":t["team"],"opponent":t["opponent"],"participation":"observed","identity_status":"target_identity_mapped","metrics":{},"workload":None,"forecast_target":True} for t in cohort]
        examples,_=(v2.nfl_examples if league=="NFL" else v1.make_examples)(rows+target_rows,metric,opp,split)
        emitted=set()
        for r in examples:
            if not r.get("forecast_target"):continue
            if r["outcome"] is not None:raise ValueError("target outcome leaked")
            key=(r["game_id"],r["player_id"],r["team"]);t=lookup[key]
            model=models[metric];p=v1.predict(model["logistic_model"],r["features"]);b=v2.boosted_predict(model["boosted_model"],r["features"])
            pred={"baseline":r["baseline"],"logistic":p,"logistic_platt":v2.platt_predict(model["calibration_maps"]["logistic"],p),"boosted":b}
            if model["calibration_maps"]["boosted"] is not None:pred["boosted_platt"]=v2.platt_predict(model["calibration_maps"]["boosted"],b)
            result.append({**{k:v for k,v in t.items() if k!="metrics"},"metric":metric,"line":r["line"],"features":r["features"],"predictions":pred})
            emitted.add(key)
        excluded[metric+":insufficient_or_ineligible_history"]+=len(cohort)-len(emitted)
    return result,dict(excluded)

def capture(root,marker,model,clock):
    day=clock.astimezone(ZONE).date().isoformat()
    if not PROTOCOL["start_date"]<=day<PROTOCOL["end_exclusive"]:return {"state":"outside_trial_window","records":0}
    # Freeze at most one daily cohort; no replacing excluded or unsuccessful outcomes.
    if any(checked(p,"capture")["game_date"]==day for p in root.glob("capture-*.json")):return {"state":"already_captured","records":0}
    before=catalog()
    targets,excluded=source_cohort(day,clock);records=[]
    for league in SPORTS:
        cohort=[t for t in targets if t["league"]==league]
        if not cohort:continue
        r,e=forecasts(v1.load(league,day),cohort,league,day,model["models"][league])
        records.extend(r);excluded.update({league+":"+k:v for k,v in e.items()})
    finished=now()
    if before!=catalog():raise ValueError("source changed during capture")
    # Recheck clock after feature generation to exclude any events that have approached start.
    timely=[r for r in records if finished+datetime.timedelta(minutes=PROTOCOL["schedule_margin_minutes"])<timestamp(r["scheduled_at"])]
    excluded["late_at_completion"]=len(records)-len(timely)
    payload={"protocol":PROTOCOL,"game_date":day,"capture_started_at":clock.isoformat(),"captured_at":finished.isoformat(),"model":marker["model"],
             "source_catalog":before,"records":timely,"excluded":excluded,"eligible_lineup_players":len(targets),
             "actual_start_independently_verified":False}
    path=immutable(root,"capture",payload) if timely else None
    return {"state":"captured" if path else "no_eligible_records","records":len(timely),"exclusions":excluded,"snapshot":path.name if path else None}
def outcome_rows(record):
    league=record["league"];gid=record["game_id"];day=datetime.date.fromisoformat(record["game_date"]).isoformat()
    if league not in SPORTS or not stable_id(gid):raise ValueError("invalid outcome game")
    if league=="NBA":
        final=query(f"SELECT coalesce((SELECT row_to_json(e) FROM nba_propline_current.events e WHERE game_id='{gid}' AND game_date='{day}'),'null'::json)")
    else:
        final=query(f"SELECT coalesce((SELECT row_to_json(e) FROM sports_core.games e WHERE league='NFL' AND game_id='{gid}' AND game_date='{day}'),'null'::json)")
    if not final or final["home_score"] is None or final["away_score"] is None:return "final_unavailable",[]
    teams={final["home"],final["away"]}
    if teams!={record["team"],record["opponent"]}:return "team_mismatch",[]
    rows=query(f"""SELECT coalesce(json_agg(r),'[]') FROM
        (SELECT player_id,team,opponent,participation,identity_status,metrics FROM sports_research.{league.lower()}_games WHERE game_id='{gid}' AND game_date='{day}') r""")
    if any({r["team"],r["opponent"]}!=teams for r in rows):return "team_mismatch",[]
    return "provider_final",rows
def reconcile(record,state,rows):
    if state!="provider_final":return {"state":state}
    matches=[r for r in rows if (r["player_id"],r["team"])==(record["player_id"],record["team"])]
    if len(matches)!=1:return {"state":"missing_or_ambiguous_player"}
    r=matches[0]
    if not v1.eligible(r):return {"state":"participation_or_identity_unverified"}
    v=r["metrics"].get(record["metric"])
    if not v1.number(v) or v%1:return {"state":"stat_unavailable"}
    return {"state":"shadow_scored","observed_value":v,"outcome":int(v>record["line"])}
def evaluate(root,marker,clock,loader=outcome_rows):
    before=catalog();results=[];groups=collections.defaultdict(list);seen=set();events={}
    for path in sorted(root.glob("capture-*.json")):
        p=checked(path,"capture")
        if p["protocol"]!=PROTOCOL or p["model"]!=marker["model"]:raise ValueError("capture protocol mismatch")
        for r in p["records"]:
            key=(r["league"],r["game_id"],r["player_id"],r["metric"])
            if key in seen:raise ValueError("duplicate frozen target")
            seen.add(key)
            base={"key":list(key),"capture":path.name,"line":r["line"],"scheduled_at":r["scheduled_at"],"captured_at":p["captured_at"],"actual_start_verified":False}
            if timestamp(p["captured_at"])>=timestamp(r["scheduled_at"]):raise ValueError("capture after scheduled start")
            if r["game_date"]>=clock.astimezone(ZONE).date().isoformat():o={"state":"awaiting_game"}
            else:
                ekey=(r["league"],r["game_id"],r["game_date"])
                if ekey not in events:events[ekey]=loader(r)
                o=reconcile(r,*events[ekey])
            results.append({**base,**o})
            if o["state"]=="shadow_scored":
                for name,prob in r["predictions"].items():groups[(r["league"],r["metric"],name)].append((prob,o["outcome"]))
    if before!=catalog():raise ValueError("source changed during reconciliation")
    report={"checked_at":clock.isoformat(),"scope":"provider-final shadow scoring; actual start and independent final source not verified",
            "validation_eligible":False,"prediction_display_allowed":False,"model":marker["model"],"source_catalog":before,
            "cohort_size":len(seen),"states":dict(collections.Counter(r["state"] for r in results)),
            "metrics":[{"league":k[0],"metric":k[1],"model":k[2],**scores(v)} for k,v in sorted(groups.items())],"records":results}
    if results:immutable(root,"evaluation",report)
    return {k:v for k,v in report.items() if k not in ("records","source_catalog","metrics")}

def active():return (ROOT/"frozen.json").is_file()
def run(activate=False):
    private_root(ROOT)
    with (ROOT/".lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if not activate and not active():return {"status":"inactive"}
        marker,model=freeze(ROOT)
        clock=now();evaluation=evaluate(ROOT,marker,clock)
        result={"status":"ok","checked_at":clock.isoformat(),"protocol":PROTOCOL,"model":marker["model"],
                "capture":capture(ROOT,marker,model,clock),"evaluation":evaluation,"api_requests":0}
        save(STATUS,result);return result
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--activate",action="store_true");a=p.parse_args();print(json.dumps(run(a.activate),indent=2))
