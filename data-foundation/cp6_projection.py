"""CP6 aggregate-only private model diagnostics. No raw forecasts, quotes or model coefficients."""
import collections,datetime,hashlib,json,math,re
from pathlib import Path
from app_projection import ROOT
from propline_sync import CACHE,save

TASKS={"NBA":("pts","reb","ast","fg3m","stl","blk"),"NFL":("passing_yards","rushing_yards","receiving_yards","receptions")}
MODELS=("baseline","logistic","logistic_platt","boosted","boosted_platt")
PRIMARY="logistic_platt"
STATES=("awaiting_game","awaiting_reconciliation","final_unavailable","team_mismatch","missing_or_ambiguous_player","participation_or_identity_unverified","stat_unavailable","shadow_scored","evidence_conflict")
def integer(v):
    if type(v) is not int or not 0<=v<=100000000:raise ValueError("invalid count")
    return v
def metric(v,max_value):
    if v is None:return None
    if type(v) not in (int,float) or not math.isfinite(v) or not 0<=v<=max_value:raise ValueError("invalid metric")
    return round(v,6)
def timestamp(v):
    if not isinstance(v,str) or len(v)>64 or datetime.datetime.fromisoformat(v.replace("Z","+00:00")).tzinfo is None:raise ValueError("invalid timestamp")
    return v
def score(s):
    n=integer(s["n"]);bins=[]
    for b in s.get("bins",[]):
        i=integer(b["bin"])
        if i>9 or len(bins)>=10 or any(x["bin"]==i for x in bins):raise ValueError("invalid bin")
        bins.append({"bin":i,"n":integer(b["n"]),"mean_prediction":metric(b["mean_prediction"],1),"observed_fraction":metric(b["observed_fraction"],1)})
    if sum(b["n"] for b in bins)!=n:raise ValueError("bin counts disagree")
    if n and any(s.get(k) is None for k in ("brier","log_loss","ece")):raise ValueError("missing score")
    if not n and any(s.get(k) is not None for k in ("brier","log_loss","ece")):raise ValueError("score with no observations")
    return {"n":n,"brier":metric(s["brier"],1),"log_loss":metric(s["log_loss"],30),"ece":metric(s["ece"],1),"bins":bins}
def build(training,audit,activation):
    if training["model"]!="chronological-boosted-v2" or training["prediction_display_allowed"] is not False:raise ValueError("unexpected training report")
    if audit["status"]!="ok" or audit["prediction_display_allowed"] is not False or audit["validation_eligible"] is not False:raise ValueError("unexpected audit")
    if activation["status"]!="ok" or activation["protocol"]["prediction_display_allowed"] is not False or activation["protocol"]["candidate"]!=PRIMARY or activation["model"]!=audit["model"]:raise ValueError("activation mismatch")
    tasks=[];history=[]
    for league,metrics in TASKS.items():
        for name in metrics:
            t=training["leagues"][league]["tasks"][name]
            if t["status"]!="retrospective_evaluated":raise ValueError("unexpected retrospective state")
            n=integer(t["holdout_n"])
            results={m:score(t["scores"][m]) for m in MODELS}
            if any(s["n"]!=n for s in results.values()):raise ValueError("retrospective cohort mismatch")
            history.append({"league":league,"metric":name,"train_n":integer(t["train_n"]),"calibration_n":integer(t["calibration_n"]),"holdout_n":n,"holdout_games":integer(t["holdout_games"]),"scores":results})
    seen=set()
    for t in audit["tasks"]:
        league=t["league"];name=t["metric"];key=(league,name)
        if league not in TASKS or name not in TASKS[league] or key in seen:raise ValueError("unknown or duplicate task")
        seen.add(key);states={k:integer(v) for k,v in t["states"].items() if k in STATES}
        enrolled=integer(t["enrolled"]);scored=integer(t["scored"])
        if sum(states.values())!=enrolled or states.get("shadow_scored",0)!=scored:raise ValueError("invalid audit counts")
        results={m:score(t["scores"][m]) for m in ("baseline",PRIMARY,"boosted","boosted_platt") if m in t["scores"]}
        if any(results[m]["n"]!=scored for m in ("baseline",PRIMARY)):raise ValueError("audit cohort mismatch")
        interval=t.get("paired_brier_interval")
        ci=None
        if interval is not None:
            lo,hi=interval["low"],interval["high"]
            if not all(type(v) in (int,float) and math.isfinite(v) and -1<=v<=1 for v in (lo,hi)) or lo>hi:raise ValueError("invalid interval")
            ci={"low":round(lo,6),"high":round(hi,6),"events":integer(interval["events"])}
        tasks.append({"league":league,"metric":name,"enrolled":enrolled,"scored":scored,"distinct_games":integer(t["distinct_games"]),"scored_games":integer(t["scored_games"]),"states":states,"scores":results,"interval":ci})
    total=integer(audit["enrolled"])
    if sum(t["enrolled"] for t in tasks)!=total:raise ValueError("total mismatch")
    days=[]
    for day,count in sorted(audit["days_captured"].items()):
        if datetime.date.fromisoformat(day).isoformat()!=day:raise ValueError("bad day")
        days.append({"date":day,"count":integer(count)})
    if sum(x["count"] for x in days)!=total:raise ValueError("day counts mismatch")
    return {"version":1,"generated_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"training_at":timestamp(training["created_at"]),"audit_at":timestamp(audit["checked_at"]),
            "trial_start":"2026-12-06","trial_end":"2027-01-10","candidate":PRIMARY,"prediction_display_allowed":False,"validation_eligible":False,
            "enrolled":total,"scored":sum(t["scored"] for t in tasks),"distinct_games":integer(audit["distinct_games"]),
            "days":days,"tasks":tasks,"historical":history,
            "blockers":["Independent actual-start and final-source verification outstanding","Synthetic statistical thresholds, not sportsbook market validation","Future evaluation and participation coverage incomplete"],
            "scope":"Private aggregate diagnostics only. Historical results are exploratory; no live forecasts."}
def publish(root=ROOT,cache=CACHE):
    if root.is_symlink() or not root.is_dir() or root.stat().st_mode&0o077:raise ValueError("private projection directory required")
    def get(name):
        p=cache/name
        if p.is_symlink() or not p.is_file() or p.stat().st_size>16*1024**2:raise ValueError("invalid input")
        return json.loads(p.read_text())
    training=get("calibrated-training-v2.json")
    audit=get("cp5-audit-status.json")
    activation=get("cp5-shadow-status.json")
    filename=activation["model"]
    if not re.fullmatch(r"model-[0-9a-f]{64}\.json",filename):raise ValueError("bad frozen model reference")
    frozen=cache/"cp5-shadow"/filename
    if frozen.is_symlink() or not frozen.is_file() or frozen.stat().st_size>16*1024**2:raise ValueError("invalid frozen model")
    raw=frozen.read_bytes()
    if filename!="model-"+hashlib.sha256(raw).hexdigest()+".json":raise ValueError("frozen model digest mismatch")
    training_hash=hashlib.sha256(json.dumps(training,sort_keys=True,separators=(",",":"),allow_nan=False).encode()).hexdigest()
    if json.loads(raw)["training_report_sha256"]!=training_hash:raise ValueError("training report differs from frozen trial")
    result=build(training,audit,activation)
    save(root/"cp6-model-diagnostics.json",result)
    receipt={"status":"ok","generated_at":result["generated_at"],"audit_at":result["audit_at"],"enrolled":result["enrolled"],"scored":result["scored"],"historical_tasks":len(result["historical"]),"prediction_display_allowed":False,
             "export_sha256":hashlib.sha256((root/"cp6-model-diagnostics.json").read_bytes()).hexdigest()}
    # A bounded receipt in the project cache lets operators verify publication
    # without exposing the private projection or per-player records.
    save(cache/"cp6-projection-status.json",receipt)
    return receipt
if __name__=="__main__":print(json.dumps(publish(),indent=2))
