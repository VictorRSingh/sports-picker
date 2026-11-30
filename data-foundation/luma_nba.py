"""LUMA documented read-only API. Keyed full snapshot; keyless sample stays separate."""
import argparse,datetime,json,math,os,sqlite3,tempfile,time,urllib.request
from pathlib import Path
from refresh import verify
CACHE=Path(__file__).resolve().parent/"cache"
URL="https://lumahoops.org/api/luma/q"
KEY=Path.home()/".config/sports-picker-data/luma.key"
CREDIT="LUMA Basketball Research (ARC v3.1, LOKI v3.3)"
COLS="season season_type game_id date pid team opp home wl min fgm fga fg3m fg3a ftm fta oreb dreb reb ast stl blk tov pf pts plus_minus".split()
def validate(page,season):
    if page.get("ok") is not True or page.get("columns")!=COLS or not page.get("warehouse_version"):raise ValueError("unexpected LUMA schema")
    for r in page["rows"]:
        if len(r)!=len(COLS):raise ValueError("row length")
        d=dict(zip(COLS,r))
        if d["season"]!=season or d["season_type"]!="regular" or not isinstance(d["game_id"],int) or not isinstance(d["pid"],int) or d["pid"]<=0 or not d["team"] or not d["opp"] or d["team"]==d["opp"] or not isinstance(d["home"],bool):raise ValueError("invalid identity")
        date=datetime.date.fromisoformat(d["date"])
        if date.year not in (season-1,season):raise ValueError("date/season mismatch")
        for k in COLS[9:]:
            v=d[k]
            if v is not None and (not isinstance(v,(int,float)) or not math.isfinite(v) or (v<0 and k!="plus_minus")):raise ValueError("invalid statistic")
        yield d
def write_snapshot(pages,season,expected=None):
    partial=expected is None
    dest=CACHE/(f"nba-luma-{season}-partial.sqlite" if partial else f"nba-luma-{season}.sqlite")
    with tempfile.TemporaryDirectory(dir=CACHE) as directory:
        db=Path(directory)/dest.name
        with sqlite3.connect(db) as c:
            c.execute("CREATE TABLE player_game(season INTEGER,game_id TEXT,player_id TEXT,game_date TEXT,team TEXT,opponent TEXT,home INTEGER,result TEXT,metrics TEXT NOT NULL,PRIMARY KEY(game_id,player_id,team))")
            c.execute("CREATE TABLE source(url TEXT,attribution TEXT,warehouse_version TEXT,coverage TEXT,expected_rows INTEGER)")
            version=None
            for page in pages:
                if version is None:version=page["warehouse_version"]
                if page["warehouse_version"]!=version:raise ValueError("source changed during pagination")
                for d in validate(page,season):
                    m={k:d[k] for k in COLS[9:]}
                    c.execute("INSERT INTO player_game VALUES(?,?,?,?,?,?,?,?,?)",(season,str(d["game_id"]),str(d["pid"]),d["date"],d["team"],d["opp"],int(d["home"]),d["wl"],json.dumps(m,allow_nan=False)))
            info=c.execute("SELECT count(*),count(DISTINCT game_id),min(game_date),max(game_date) FROM player_game").fetchone()
            if expected is not None and info[0]!=expected:raise ValueError("coverage mismatch")
            c.execute("INSERT INTO source VALUES(?,?,?,?,?)",(URL,CREDIT,version,"sample only" if partial else "provider regular-season count matched",expected))
            c.execute("CREATE INDEX player_date ON player_game(player_id,game_date)")
        verify(db,dest,"SELECT count(*) FROM player_game");os.replace(db,dest)
        print("LUMA",season,"partial",partial,"rows,games,date range",info,flush=True)
def keyed(season):
    if not KEY.is_file() or KEY.stat().st_mode&0o077:raise ValueError("configure private LUMA key file (0600)")
    key=KEY.read_text().strip()
    if not key:raise ValueError("empty key")
    last=0.0
    def query(sql):
        nonlocal last
        time.sleep(max(0,5.0-(time.monotonic()-last)))
        req=urllib.request.Request(URL,data=json.dumps({"tool":"sql","args":{"query":sql}}).encode(),headers={"Content-Type":"application/json","x-luma-key":key,"User-Agent":"SportsPicker-DataEvaluation/0.1"})
        last=time.monotonic()
        with urllib.request.urlopen(req,timeout=30) as r:d=json.load(r)
        if d.get("ok") is not True:raise ValueError("LUMA query rejected")
        return d
    where=f"season={season} and season_type='regular'"
    before=query("select count(*) as n from box_game where "+where)
    n=int(before["rows"][0][0])
    if not 0<n<=40000:raise ValueError("unexpected season count")
    # Page checkpoints are version-scoped; do not combine different warehouse versions.
    import hashlib
    version_key=hashlib.sha256(str(before["warehouse_version"]).encode()).hexdigest()[:20]
    checkpoint=CACHE/"luma-pages"/str(season)/version_key
    checkpoint.mkdir(parents=True,exist_ok=True)
    def pages():
        for offset in range(0,n,200):
            path=checkpoint/f"{offset}.json"
            if path.exists():
                page=json.loads(path.read_text())
            else:
                page=query("select * from box_game where "+where+f" order by game_id,pid,team limit 200 offset {offset}")
            if page["warehouse_version"]!=before["warehouse_version"] or len(page["rows"])!=min(200,n-offset):raise ValueError("page mismatch")
            list(validate(page,season))
            if not path.exists():
                tmp=path.with_suffix(".tmp");tmp.write_text(json.dumps(page,separators=(",",":")));os.replace(tmp,path)
            if offset%2000==0:print("NBA page checkpoint",season,offset,n,flush=True)
            yield page
        after=query("select count(*) as n from box_game where "+where)
        if after["warehouse_version"]!=before["warehouse_version"] or after["rows"]!=before["rows"]:raise ValueError("source changed during fetch")
    write_snapshot(pages(),season,n)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--season",type=int,default=2027);p.add_argument("--sample",action="store_true");a=p.parse_args()
    if not 2022<=a.season<=2027:raise SystemExit("season outside supported pilot")
    if a.sample:
        write_snapshot([json.loads((CACHE/"luma-nba-2027-box-page0.json").read_text())],2027)
    else:keyed(a.season)
