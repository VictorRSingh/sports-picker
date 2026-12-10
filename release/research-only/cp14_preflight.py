"""Owner-run CP14 release rehearsal. No deployment, database writes or provider requests."""
import datetime as dt, hashlib, json, os, subprocess, tempfile, time, uuid
from pathlib import Path
from stage import stage, REPO
UTC=dt.timezone.utc
ROOT=Path.home()/".local/share/sports-picker-data"
RECEIPT=REPO/"data-foundation/cache/cp14-preflight-status.json"
FILES=("research.json","odds.json","price-context.json")
def now():return dt.datetime.now(UTC)
def sha(raw):return hashlib.sha256(raw).hexdigest()
def load(root,name):
    p=root/name
    if root.is_symlink() or p.is_symlink() or not p.is_file() or not 0<p.stat().st_size<=32*1024*1024:
        raise ValueError("missing or invalid "+name)
    raw=p.read_bytes()
    if len(raw)>32*1024*1024:raise ValueError("oversized "+name)
    return json.loads(raw),sha(raw)
def age(value):
    try:
        t=dt.datetime.fromisoformat(value.replace("Z","+00:00"))
        if t.tzinfo is None:return {"state":"unknown"}
        minutes=round((now()-t).total_seconds()/60,1)
        return {"timestamp":value,"age_minutes":minutes,"state":"future" if minutes<0 else "stale" if minutes>60 else "recent_unconfirmed"}
    except (ValueError,TypeError,AttributeError):return {"state":"unknown"}
def inspect_bundle(root):
    result={"status":"unavailable"}
    try:
        loaded={n:load(root,n) for n in FILES}
        research,rhash=loaded[FILES[0]];odds,ohash=loaded[FILES[1]];context,chash=loaded[FILES[2]]
        if any(v[0].get("version")!=1 for v in loaded.values()):raise ValueError("wrong version")
        if context.get("research_sha256")!=rhash or context.get("odds_sha256")!=ohash:raise ValueError("projection hash mismatch")
        leagues=research["leagues"]
        if set(leagues)!={"NBA","NFL","NHL","MLB"} or any(x.get("predictions_enabled") is not False or x.get("odds_enabled") is not False for x in leagues.values()):raise ValueError("unexpected research flags")
        events=research["events"]
        if not isinstance(events,list) or len(events)>200:raise ValueError("invalid event list")
        feeds=odds["feeds"]
        if not isinstance(feeds,list) or len(feeds)>2:raise ValueError("invalid odds feeds")
        if not isinstance(context["events"],list):raise ValueError("invalid context events")
        result={"status":"coherent_saved_bundle","hashes":{n:x[1] for n,x in loaded.items()},"research_age":age(research.get("generated_at")),"context_age":age(context.get("generated_at")),"events":len(events),"listed_players":sum(len(e["players"]) for e in events),"context_events":len(context["events"]),"roster_dates":sorted({e["game_date"] for e in events}),"lineup_freshness":{},"odds":[]}
        for league in ("NBA","NFL"):
            samples=[age(e.get("lineup_freshness",{}).get("fetched_at"))["state"] for e in events if e.get("league")==league]
            result["lineup_freshness"][league]={k:samples.count(k) for k in sorted(set(samples))}
        for f in feeds:
            rows=f["rows"]
            if f.get("sport") not in ("basketball_nba","football_nfl") or not isinstance(rows,list) or len(rows)>20000:raise ValueError("invalid odds feed")
            result["odds"].append({"sport":f["sport"],"quotes":len(rows),"events":len({r["event_id"] for r in rows}),"fetch":age(f.get("fetched_at"))})
        if root.name=="public-projection":
            extra=[p for p in root.iterdir() if p.name not in FILES]
            result["unexpected_entries"]=len(extra)
            if extra:result["status"]="unexpected_public_files"
    except Exception as e:result={"status":"unavailable","reason":type(e).__name__+": "+str(e)[:160]}
    return result
def inspect_models():
    try:
        m,digest=load(ROOT/"app-projection","cp6-model-diagnostics.json")
        if m.get("prediction_display_allowed") is not False or m.get("validation_eligible") is not False:raise ValueError("unsafe model flags")
        return {"status":"aggregate_present","sha256":digest,"generated":age(m.get("generated_at")),"audit":age(m.get("audit_at")),"enrolled":m["enrolled"],"scored":m["scored"],"historical_categories":len(m["historical"])}
    except Exception as e:return {"status":"unavailable","reason":type(e).__name__+": "+str(e)[:160]}
def docker(*args,timeout=90,capture=True):
    return subprocess.run(["docker",*args],check=True,timeout=timeout,text=True,capture_output=capture).stdout.strip() if capture else subprocess.run(["docker",*args],check=True,timeout=timeout).returncode
def fixtures(root):
    stamp=now().isoformat();day=stamp[:10]
    def put(name,value):
        raw=json.dumps(value,separators=(",",":")).encode()
        (root/name).write_bytes(raw);(root/name).chmod(0o644)
        return sha(raw)
    stats={"season":{"n":5,"mean":40,"min":0,"max":80,"median":40},"last_five_appearances":{"n":5,"mean":40},"preceding_ten_appearances":{"n":0,"mean":None}}
    player={"provider_player_id":"espn:111","historical_player_id":"espn:111","provider_name":"CP14 Fixture Receiver","team":"AAA","position":"WR","source_role":"starter","source_lineup_status":"unverified","research_state":"descriptive_only","history_rows":5,"max_metric_observations":5,"injury_reports":[],"injury_interpretation":"unknown","performance":{"receiving_yards":stats},"workload":None}
    rh=put("research.json",{"version":1,"generated_at":stamp,"scope":"CP14 synthetic fixture","leagues":{l:{"state":"descriptive_only" if l in ("NBA","NFL") else "disabled_incomplete_data","predictions_enabled":False,"odds_enabled":False} for l in ("NBA","NFL","NHL","MLB")},"events":[{"league":"NFL","event_id":"123","game_date":day,"teams":["AAA","BBB"],"coverage":{},"lineup_freshness":{"fetched_at":stamp},"injury_freshness":{"fetched_at":stamp},"history_as_of_exclusive":day,"players":[player]}]})
    rows=[{"quote_id":sha(str(i).encode()),"event_id":"123","home_team":"BBB","away_team":"AAA","commence_time":(now()+dt.timedelta(days=1)).isoformat(),"player_id":"espn:111","provider_name":player["provider_name"],"bookmaker":book,"metric":"receiving_yards","side":side,"line":line,"american_price":-110,"source_updated_at":stamp,"fetched_at":stamp,"live":False} for i,(book,side,line) in enumerate([("draftkings","over","40.5"),("draftkings","under","40.5"),("fanduel","over","42.5")])]
    oh=put("odds.json",{"version":1,"feeds":[{"sport":"football_nfl","provider":"fixture","fetched_at":stamp,"rows":rows}]})
    put("price-context.json",{"version":1,"generated_at":stamp,"research_sha256":rh,"odds_sha256":oh,"events":[{"league":"NFL","event_id":"123","game_date":day,"players":[{**player,"last_observed_team":"AAA","recent_observations":[{"date":"2026-01-01","team":"AAA","metrics":{"receiving_yards":0}}]}]}]})
    # Private sentinel files must never be read or served by the public variant.
    for name in ("selection-review.json","cp6-model-diagnostics.json","ai-summary.json","model-status.json"):
        put(name,{"version":1,"scope":"CP14_PRIVATE_SENTINEL"})
SMOKE="""const paths=[['/research-preview?league=NFL','Build Your Picks'],['/research-preview?league=NFL&event=123','Build Your Picks'],['/research-preview?league=NFL&event=123&view=roster','CP14 Fixture Receiver'],['/research-preview/prices?league=NFL&event=123&player=espn%3A111','Build Your Picks'],['/research-preview/saved','Research selection tracker']];
const out=[];
for (const [p,s] of paths){const r=await fetch('http://127.0.0.1:3003'+p);const body=await r.text();if(r.status!==200||!body.includes(s)||body.includes('CP14_PRIVATE_SENTINEL')||body.includes('Persistent research records'))throw Error('Public smoke failed '+p+' status '+r.status);out.push(p+' OK')}
for (const p of ['/api/research/v1','/api/ai/betting','/research-preview/models','/src.zip','/selection-review.json','/cp6-model-diagnostics.json']){const r=await fetch('http://127.0.0.1:3003'+p);const body=await r.text();if(r.status!==404||body.includes('CP14_PRIVATE_SENTINEL'))throw Error('Excluded route '+p+' status '+r.status);out.push(p+' blocked')}
console.log(JSON.stringify(out));"""
def main():
    r={"started_at":now().isoformat(),"status":"checking","actual_exports":{},"deployment_performed":False,"deployment_ready":False}
    container_id=None
    try:
        r["actual_exports"]={n:inspect_bundle(ROOT/n) for n in ("app-projection","public-projection")}
        r["private_models"]=inspect_models()
        public_data=r["actual_exports"]["public-projection"]
        r["data_gate"]={"coherent_public_bundle":public_data.get("status")=="coherent_saved_bundle","freshness_review_required":True,"scope":"Saved snapshots only; review age, source permissions, and actual mount before cutover."}
        print(json.dumps({"actual_exports":r["actual_exports"],"private_models":r["private_models"]},indent=2),flush=True)
        with tempfile.TemporaryDirectory(prefix="sports-cp14-") as tmp:
            base=Path(tmp);base.chmod(0o755)
            public=base/"public";private=base/"private";fixture=base/"fixture"
            for p in (public,private,fixture):p.mkdir()
            r["stage"]={"public":stage(public,"public"),"private":stage(private,"private")}
            digest=r["stage"]["public"]["sha256"]
            tag="sports-picker-research:cp14-public-"+digest[:16]
            print("Building isolated candidate",tag,flush=True)
            docker("build","--label","sports-picker.release.mode=public","--label","sports-picker.release.source-sha256="+digest,"-t",tag,str(public),timeout=900,capture=False)
            image=docker("image","inspect",tag,"--format","{{.Id}}")
            r["candidate"]={"tag":tag,"image_id":image,"source_sha256":digest}
            fixtures(fixture);fixture.chmod(0o755)
            name="sports-cp14-smoke-"+uuid.uuid4().hex[:12]
            try:
                container_id=docker("run","-d","--name",name,"--network","none","--cap-drop","ALL","--security-opt","no-new-privileges","--memory","1g","--pids-limit","128","--mount","type=bind,src="+str(fixture)+",dst=/projection,readonly","-e","HOSTNAME=127.0.0.1","-e","SPORTS_RESEARCH_PRIVATE_PREVIEW=1","-e","SPORTS_RESEARCH_PROJECTION=/projection/research.json",image)
                deadline=time.monotonic()+90
                while True:
                    try:
                        docker("exec",container_id,"node","-e","fetch('http://127.0.0.1:3003/research-preview').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))",timeout=10)
                        break
                    except subprocess.SubprocessError:
                        if time.monotonic()>deadline:raise RuntimeError("Candidate readiness timeout")
                        time.sleep(2)
                r["smoke"]=json.loads(docker("exec",container_id,"node","--input-type=module","-e",SMOKE,timeout=90))
            finally:
                if container_id:
                    docker("rm","-f",container_id)
                    container_id=None
        r["status"]="candidate_passed"
    except Exception as e:
        r["status"]="failed_or_blocked";r["error"]=type(e).__name__+": "+str(e)[:400]
    finally:
        r["completed_at"]=now().isoformat()
        RECEIPT.parent.mkdir(exist_ok=True)
        temp=RECEIPT.with_suffix(".tmp");temp.write_text(json.dumps(r,indent=2)+"\n");os.replace(temp,RECEIPT)
        print(json.dumps(r,indent=2),flush=True)
    return 0 if r["status"]=="candidate_passed" else 1
if __name__=="__main__":raise SystemExit(main())
