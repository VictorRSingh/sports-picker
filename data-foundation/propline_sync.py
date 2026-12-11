"""Quota-bounded PropLine availability ingestion. No odds polling."""
import argparse,datetime,fcntl,json,os,sqlite3,time,urllib.request,urllib.error,tempfile
from pathlib import Path
import postgres_import
CACHE=Path(__file__).resolve().parent/"cache"
KEY=Path.home()/".config/sports-picker-data/propline.key"
BASE="https://api.prop-line.com/v1/sports/"
SPORTS=("basketball_nba","hockey_nhl","football_nfl","baseball_mlb")
CAP=450
RESERVE=550
FEEDS=[(s,"injuries") for s in SPORTS]+[(s,"lineups") for s in SPORTS[:3]]
def now():return datetime.datetime.now(datetime.timezone.utc)
def save(path,data):
    with tempfile.NamedTemporaryFile(mode="w",dir=path.parent,delete=False) as f:
        tmp=Path(f.name);json.dump(data,f,allow_nan=False)
    os.replace(tmp,path)
def read(path,default):
    try:return json.loads(path.read_text())
    except FileNotFoundError:return default
def ledger(day):
    return {"day":day,"attempts":0,"provider_remaining":None,"blocked_until":0}
def permitted(q):
    return q["attempts"]<CAP and (q["provider_remaining"] is None or q["provider_remaining"]>RESERVE) and time.time()>=q["blocked_until"]
def fetch(s,kind,q,key,path):
    if not permitted(q):raise RuntimeError("local quota guard")
    q["attempts"]+=1;save(path,q)
    req=urllib.request.Request(BASE+s+"/"+kind,headers={"X-API-Key":key,"Accept":"application/json","User-Agent":"SportsPicker/0.1"})
    def headers(h):
        for field,name in (("X-Daily-Remaining","provider_remaining"),("X-Daily-Used","provider_used"),("X-Daily-Limit","provider_limit"),("X-Daily-Reset","reset")):
            if h.get(field) is not None:q[name]=int(h[field])
        save(path,q)
    try:
        with urllib.request.urlopen(req,timeout=25) as r:
            # NBA bulk player-prop boards can exceed the ordinary feed limit.
            limit=(32 if s=="basketball_nba" and kind.startswith("odds?") else 8)*1024*1024
            headers(r.headers);b=r.read(limit+1)
            if len(b)>limit:raise ValueError(f"response too large (limit {limit//1024//1024} MiB)")
            return json.loads(b)
    except urllib.error.HTTPError as e:
        headers(e.headers)
        if e.code in (401,403,429):
            delay=max(60,int(e.headers.get("Retry-After","60"))) if e.headers.get("Retry-After","60").isdigit() else 900
            q["blocked_until"]=max(time.time()+delay,q.get("reset",0) if q.get("provider_remaining")==0 else 0)
            save(path,q)
        raise
def normalize(s,kind,data):
    if not isinstance(data,dict) or data.get("sport")!=s:raise ValueError("unexpected sport/response")
    field="games" if kind=="lineups" else "players"
    entries=data.get(field)
    if not isinstance(entries,list) or data.get("count")!=len(entries):raise ValueError("count mismatch")
    rows=[]
    for e in entries:
        if not isinstance(e,dict):raise ValueError("invalid record")
        if kind=="lineups":
            if e.get("event_id") is None or not isinstance(e.get("teams"),list):raise ValueError("missing game identity")
            for t in e["teams"]:
                if not t.get("team_abbr") or not isinstance(t.get("players"),list):raise ValueError("invalid team")
                for p in t["players"]:
                    if not p.get("player_id") or not p.get("player_name") or not p.get("role") or p.get("status") not in ("expected","confirmed"):raise ValueError("invalid lineup player")
                    rows.append((str(e["event_id"]),str(p["player_id"]),t["team_abbr"],p["player_name"],p["status"],p["role"],json.dumps({**p,"game_date":e.get("game_date"),"source_game_id":e.get("source_game_id"),"team_updated_at":t.get("updated_at")},allow_nan=False)))
        elif kind=="injuries":
            if not e.get("player_name"):raise ValueError("missing injury player name")
            rows.append(("",str(e["player_id"]) if e.get("player_id") else None,e.get("team_abbr"),e["player_name"],e.get("status_code"),None,json.dumps(e,allow_nan=False)))
        else:
            if not e.get("player_id") or not e.get("name") or e.get("nba_person_id") is None:raise ValueError("missing crosswalk identity")
            rows.append(("",str(e["player_id"]),e.get("team_abbr"),e["name"],None,None,json.dumps(e,allow_nan=False)))
    return rows
def publish(s,kind,data):
    rows=normalize(s,kind,data)
    stem="propline_"+s+"_"+kind.replace("/","_")
    dest=CACHE/(stem+".sqlite")
    # Keep empty successful responses for lineups (no games); flag empty injury response as suspicious if prior nonempty.
    if kind=="injuries" and not rows and dest.exists():
        with sqlite3.connect(dest) as c:
            if c.execute("select count(*) from records").fetchone()[0]:raise ValueError("empty injury response; retained previous snapshot")
    with tempfile.TemporaryDirectory(dir=CACHE) as d:
        db=Path(d)/dest.name
        with sqlite3.connect(db) as c:
            c.execute("CREATE TABLE source(url TEXT,attribution TEXT,fetched_at TEXT,source_count INTEGER,record_count INTEGER)")
            c.execute("CREATE TABLE records(row_number INTEGER PRIMARY KEY,event_id TEXT,player_id TEXT,team TEXT,name TEXT,status TEXT,role TEXT,metrics TEXT NOT NULL)")
            c.execute("INSERT INTO source VALUES(?,?,?,?,?)",(BASE+s+"/"+kind,"PropLine API",now().isoformat(),data["count"],len(rows)))
            c.executemany("INSERT INTO records VALUES(?,?,?,?,?,?,?,?)",[(i,*r) for i,r in enumerate(rows,1)])
            c.execute("CREATE INDEX player_lookup ON records(player_id)")
            if c.execute("PRAGMA integrity_check").fetchone()[0]!="ok":raise ValueError("invalid snapshot")
        os.replace(db,dest)
    old=postgres_import.SOURCES
    try:
        postgres_import.SOURCES={stem:(dest.name,"PropLine API","internal use; no bulk redistribution; current snapshot")}
        postgres_import.main()
    finally:postgres_import.SOURCES=old
    return {"source_count":data["count"],"records":len(rows)}
def feed_is_current(entry,day):
    return entry.get("status")=="ok" and entry.get("day")==day
def summarize(status,day,feeds):
    missing=[s+"/"+k for s,k in feeds if not feed_is_current(status.get(s+"/"+k,{}),day)]
    return {"status":"ok" if not missing else "stale","day":day,"current_feeds":len(feeds)-len(missing),"total_feeds":len(feeds),"missing_or_failed":missing}
def run(failed_only=False):
    with (CACHE/".propline.lock").open("a") as lock:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:raise RuntimeError("PropLine sync already running")
        if not KEY.is_file() or KEY.stat().st_mode&0o077:raise ValueError("private key file required")
        key=KEY.read_text().strip()
        if not key:raise ValueError("empty key")
        day=now().date().isoformat();path=CACHE/"propline-quota.json";q=read(path,ledger(day))
        if q.get("day")!=day:
            previous=q.get("blocked_until",0);q=ledger(day);q["blocked_until"]=previous
        statuspath=CACHE/"propline-status.json";status=read(statuspath,{})
        required=[*FEEDS,("basketball_nba","players/ids")]
        feeds=[(s,k) for s,k in required if (k!="players/ids" and not failed_only) or not feed_is_current(status.get(s+"/"+k,{}),day)]
        for s,kind in feeds:
            k=s+"/"+kind
            if not permitted(q):print("quota guard stopped polling",flush=True);break
            stop=False
            try:
                d=fetch(s,kind,q,key,path)
                if kind=="injuries":
                    entries=d.get("players",[]) if isinstance(d,dict) else []
                    print("injury schema",s,"count",d.get("count"),"actual",len(entries),"missing",{f:sum(not x.get(f) for x in entries) for f in ("player_id","player_name","team_abbr","status_code")},flush=True)
                    # Rows without upstream IDs remain visible as unresolved, never joined by name.
                info=publish(s,kind,d)
                status[k]={"status":"ok","day":day,"last_success":now().isoformat(),**info}
            except Exception as e:
                status[k]={**status.get(k,{}),"status":"failed","checked_at":now().isoformat(),"error_type":type(e).__name__,"http_status":getattr(e,"code",None)}
                stop=getattr(e,"code",None) in (401,403,429)
            save(statuspath,status);print(k,status[k],flush=True)
            if stop:break
            time.sleep(.4)
        print("quota",q,flush=True)
        return summarize(status,day,required)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--failed-only",action="store_true");a=p.parse_args()
    result=run(a.failed_only);print(json.dumps(result),flush=True)
    raise SystemExit(0 if result["status"]=="ok" else 1)
