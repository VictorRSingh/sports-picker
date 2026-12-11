"""Isolated, reproducible historical data pilot; no production database writes."""
import csv, io, sqlite3, zipfile, hashlib, json, datetime, pathlib, urllib.request, argparse
ROOT=pathlib.Path(__file__).resolve().parent
CACHE=ROOT/"cache"
NFL_FIELDS=("passing_yards","passing_tds","attempts","completions","carries","rushing_yards","rushing_tds","receptions","targets","receiving_yards","receiving_tds")
MLB_FIELDS={"batting":("b_pa","b_ab","b_h","b_d","b_t","b_hr","b_rbi","b_r","b_k","b_w","b_sb"),"pitching":("p_ipouts","p_bfp","p_h","p_hr","p_r","p_er","p_w","p_k","p_gs")}
NFL_YEARS=range(2021,2027)
MLB_YEARS=range(2021,2026)
URLS={**{f"nfl-{y}.csv":f"https://github.com/nflverse/nflverse-data/releases/download/stats_player/stats_player_week_{y}.csv" for y in NFL_YEARS},"nfl-games.csv":"https://raw.githubusercontent.com/nflverse/nfldata/master/data/games.csv",**{f"mlb-{y}.zip":f"https://www.retrosheet.org/downloads/{y}/{y}csvs.zip" for y in MLB_YEARS}}
SCHEMA="""
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS sources(id TEXT PRIMARY KEY,url TEXT NOT NULL,sha256 TEXT NOT NULL,bytes INTEGER NOT NULL, imported_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS games(league TEXT NOT NULL,game_id TEXT NOT NULL,season INTEGER NOT NULL,game_date TEXT NOT NULL,week INTEGER,phase TEXT NOT NULL,away TEXT NOT NULL,home TEXT NOT NULL,away_score INTEGER,home_score INTEGER,source TEXT NOT NULL REFERENCES sources(id),PRIMARY KEY(league,game_id));
CREATE TABLE IF NOT EXISTS players(league TEXT NOT NULL,player_id TEXT NOT NULL,name TEXT,PRIMARY KEY(league,player_id));
CREATE TABLE IF NOT EXISTS player_stats(league TEXT NOT NULL,game_id TEXT NOT NULL,player_id TEXT NOT NULL,team TEXT NOT NULL,opponent TEXT NOT NULL,category TEXT NOT NULL,position TEXT,metrics TEXT NOT NULL,source TEXT NOT NULL REFERENCES sources(id),PRIMARY KEY(league,game_id,player_id,team,category),FOREIGN KEY(league,game_id) REFERENCES games(league,game_id),FOREIGN KEY(league,player_id) REFERENCES players(league,player_id));
CREATE INDEX IF NOT EXISTS player_history ON player_stats(league,player_id,category,game_id);
CREATE INDEX IF NOT EXISTS game_date ON games(league,game_date);
CREATE TABLE IF NOT EXISTS rejected(source TEXT NOT NULL,row_number INTEGER NOT NULL,category TEXT NOT NULL,reason TEXT NOT NULL,PRIMARY KEY(source,row_number,category));
"""
def number(v):
    if v is None or v.strip() in ("","NA","NaN"):return None
    return int(v)
def date(v):
    return datetime.date.fromisoformat(v if "-" in v else f"{v[:4]}-{v[4:6]}-{v[6:]}").isoformat()
def metrics(r,fields):
    return json.dumps({k:number(r[k]) for k in fields},sort_keys=True,separators=(",",":"))
def csv_rows(path):
    with path.open(encoding="utf-8-sig",newline="") as f:yield from csv.DictReader(f)
def zipped_rows(z,suffix):
    names=[n for n in z.namelist() if n.endswith(suffix)]
    if len(names)!=1:raise ValueError("unexpected archive schema: "+suffix)
    with z.open(names[0]) as f:
        yield from csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig",newline=""))
def register(c,name):
    p=CACHE/name;raw=p.read_bytes()
    c.execute("INSERT INTO sources VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET url=excluded.url,sha256=excluded.sha256,bytes=excluded.bytes,imported_at=excluded.imported_at",(name,URLS[name],hashlib.sha256(raw).hexdigest(),len(raw),datetime.datetime.now(datetime.timezone.utc).isoformat()))
def game(c,l,g,y,d,w,phase,a,h,ascore,hscore,src):
    if not all([g,a,h,phase]):raise ValueError("missing game identity")
    c.execute("INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(league,game_id) DO UPDATE SET season=excluded.season,game_date=excluded.game_date,week=excluded.week,phase=excluded.phase,away=excluded.away,home=excluded.home,away_score=excluded.away_score,home_score=excluded.home_score,source=excluded.source",(l,g,y,date(d),w,phase,a,h,ascore,hscore,src))
def stat(c,l,g,p,name,team,opp,cat,pos,m,src,i):
    if not all([g,p,team,opp]) or p=="NA":
        c.execute("INSERT INTO rejected VALUES(?,?,?,?)",(src,i,cat,"missing identity"));return
    sides=c.execute("SELECT away,home FROM games WHERE league=? AND game_id=?",(l,g)).fetchone()
    if sides is None or set(sides)!={team,opp}:
        c.execute("INSERT INTO rejected VALUES(?,?,?,?)",(src,i,cat,"game/team mismatch"));return
    c.execute("INSERT INTO players VALUES(?,?,?) ON CONFLICT(league,player_id) DO UPDATE SET name=COALESCE(excluded.name,players.name)",(l,p,name))
    c.execute("INSERT INTO player_stats VALUES(?,?,?,?,?,?,?,?,?)",(l,g,p,team,opp,cat,pos,m,src))
def import_all(db):
    c=sqlite3.connect(db);c.executescript(SCHEMA)
    try:
        with c:
            # Atomic replacement of only this pilot's source snapshots; corrections and deletions propagate.
            for t in ("player_stats","rejected","players","games","sources"):c.execute("DELETE FROM "+t)
            for n in URLS:register(c,n)
            for r in csv_rows(CACHE/"nfl-games.csv"):
                if int(r["season"]) in NFL_YEARS:game(c,"NFL",r["game_id"],int(r["season"]),r["gameday"],int(r["week"]),r["game_type"],r["away_team"],r["home_team"],number(r["away_score"]),number(r["home_score"]),"nfl-games.csv")
            for y in NFL_YEARS:
                src=f"nfl-{y}.csv"
                for i,r in enumerate(csv_rows(CACHE/src),2):
                    stat(c,"NFL",r["game_id"],r["player_id"],r["player_display_name"] or None,r["team"],r["opponent_team"],"offense",r["position"],metrics(r,NFL_FIELDS),src,i)
            for y in MLB_YEARS:
                src=f"mlb-{y}.zip"
                with zipfile.ZipFile(CACHE/src) as z:
                    for r in zipped_rows(z,"gameinfo.csv"):
                        game(c,"MLB",r["gid"],int(r["season"]),r["date"],None,r["gametype"],r["visteam"],r["hometeam"],number(r["vruns"]),number(r["hruns"]),src)
                    for cat,fields in MLB_FIELDS.items():
                        for i,r in enumerate(zipped_rows(z,cat+".csv"),2):
                            if r["stattype"]!="value":continue
                            stat(c,"MLB",r["gid"],r["id"],None,r["team"],r["opp"],cat,None,metrics(r,fields),src,i)
            if c.execute("PRAGMA foreign_key_check").fetchall():raise RuntimeError("foreign key validation failed")
        for t in ("games","players","player_stats"):
            print(t,c.execute(f"SELECT league,count(*) FROM {t} GROUP BY league").fetchall())
        print("quarantine",c.execute("SELECT source,reason,count(*) FROM rejected GROUP BY source,reason").fetchall())
        print("integrity",c.execute("PRAGMA integrity_check").fetchone()[0])
    finally:c.close()
def fetch():
    CACHE.mkdir(exist_ok=True)
    for name,url in URLS.items():
        with urllib.request.urlopen(urllib.request.Request(url,headers={"User-Agent":"SportsPicker-DataFoundation/0.1"}),timeout=30) as r:raw=r.read(65*1024*1024+1)
        if not raw or len(raw)>65*1024*1024:raise ValueError("download size limit")
        dest=CACHE/name;tmp=dest.with_suffix(dest.suffix+".part");tmp.write_bytes(raw);tmp.replace(dest)
        print("downloaded",name,len(raw),flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--fetch",action="store_true");a=p.parse_args()
    if a.fetch:fetch()
    import_all(CACHE/"pilot.sqlite")
