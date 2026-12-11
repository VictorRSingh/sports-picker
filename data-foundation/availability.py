"""Historical NFL injury reports and Retrosheet player identity snapshots."""
import csv,hashlib,io,sqlite3,zipfile,tempfile,os,datetime,json
from pathlib import Path
from refresh import verify,download
CACHE=Path(__file__).resolve().parent/"cache"
def injury_url(year):return f"https://github.com/nflverse/nflverse-data/releases/download/injuries/injuries_{year}.csv"
def digest(p):
    with p.open("rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()
def nullable(s):return None if s in ("","NA",None) else s
def injuries(raw=CACHE):
    dest=CACHE/"nfl-injuries.sqlite"
    with tempfile.TemporaryDirectory(dir=CACHE) as d:
        db=Path(d)/dest.name
        with sqlite3.connect(db) as c:
            c.executescript("CREATE TABLE source(season INTEGER PRIMARY KEY,url TEXT,sha256 TEXT); CREATE TABLE report(season INTEGER,row_number INTEGER,week INTEGER,phase TEXT,team TEXT,player_id TEXT,name TEXT,position TEXT,report_status TEXT,practice_status TEXT,metrics TEXT,PRIMARY KEY(season,row_number)); CREATE TABLE rejected(season INTEGER,row_number INTEGER,reason TEXT,PRIMARY KEY(season,row_number));")
            for y in range(2021,2027):
                p=raw/f"nfl-injuries-{y}.csv"
                c.execute("INSERT INTO source VALUES(?,?,?)",(y,injury_url(y),digest(p)))
                with p.open(encoding="utf-8-sig") as f:
                    for i,r in enumerate(csv.DictReader(f),2):
                        try:
                            week=int(r["week"])
                            if int(r["season"])!=y or not 1<=week<=23 or not nullable(r["team"]) or not nullable(r["gsis_id"]):raise ValueError("missing identity or invalid season/week")
                            m={k:nullable(r.get(k)) for k in ("report_primary_injury","report_secondary_injury","practice_primary_injury","practice_secondary_injury","date_modified")}
                            c.execute("INSERT INTO report VALUES(?,?,?,?,?,?,?,?,?,?,?)",(y,i,week,r["game_type"],r["team"],r["gsis_id"],r["full_name"],r["position"],nullable(r["report_status"]),nullable(r["practice_status"]),json.dumps(m)))
                        except (KeyError,ValueError,sqlite3.IntegrityError) as e:c.execute("INSERT INTO rejected VALUES(?,?,?)",(y,i,str(e)))
            c.execute("CREATE INDEX injury_player_week ON report(player_id,season,week)")
            info=c.execute("SELECT season,count(*),max(week) FROM report GROUP BY season").fetchall()
            print("injuries",info,"rejected",c.execute("SELECT count(*) FROM rejected").fetchone()[0],flush=True)
        verify(db,dest,"SELECT count(*) FROM report")
        os.replace(db,dest)
    return {"seasons":info}
def mlb():
    dest=CACHE/"mlb-identities.sqlite"
    with tempfile.TemporaryDirectory(dir=CACHE) as d:
        db=Path(d)/dest.name
        with sqlite3.connect(db) as c:
            c.executescript("CREATE TABLE source(season INTEGER PRIMARY KEY,url TEXT,sha256 TEXT,attribution TEXT); CREATE TABLE roster(season INTEGER,player_id TEXT,team TEXT,first_name TEXT,last_name TEXT,bats TEXT,throws TEXT,games INTEGER,starts_pitching INTEGER,PRIMARY KEY(season,player_id,team)); CREATE TABLE players(player_id TEXT PRIMARY KEY,name TEXT); CREATE TABLE unresolved(player_id TEXT PRIMARY KEY,reason TEXT);")
            for y in range(2021,2026):
                p=CACHE/f"mlb-{y}.zip"
                c.execute("INSERT INTO source VALUES(?,?,?,?)",(y,f"https://www.retrosheet.org/downloads/{y}/{y}csvs.zip",digest(p),"The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at www.retrosheet.org."))
                with zipfile.ZipFile(p) as z,z.open(f"{y}allplayers.csv") as f:
                    for r in csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig")):
                        if not r["id"] or not r["team"]:raise ValueError("missing identity")
                        c.execute("INSERT INTO roster VALUES(?,?,?,?,?,?,?,?,?)",(y,r["id"],r["team"],r["first"],r["last"],nullable(r["bat"]),nullable(r["throw"]),int(r["g"]),int(r["g_sp"])))
            c.execute("INSERT INTO players SELECT player_id,min(trim(first_name||' '||last_name)) FROM roster GROUP BY player_id HAVING count(DISTINCT trim(first_name||' '||last_name))=1")
            c.execute("INSERT INTO unresolved SELECT DISTINCT player_id,'conflicting names' FROM roster WHERE player_id NOT IN (SELECT player_id FROM players)")
            print("MLB identities",c.execute("SELECT count(*) FROM players").fetchone()[0],"roster rows",c.execute("SELECT count(*) FROM roster").fetchone()[0],"conflicts",c.execute("SELECT count(*) FROM unresolved").fetchone()[0],flush=True)
        verify(db,dest,"SELECT count(*) FROM players");os.replace(db,dest)
def refresh_injuries():
    with tempfile.TemporaryDirectory(dir=CACHE) as d:
        stage=Path(d)
        for y in range(2021,2027):
            name=f"nfl-injuries-{y}.csv"
            if y==2026:download(injury_url(y),stage/name,20*1024**2)
            else:os.link(CACHE/name,stage/name)
        result=injuries(stage)
        os.replace(stage/"nfl-injuries-2026.csv",CACHE/"nfl-injuries-2026.csv")
        return result
if __name__=="__main__":injuries();mlb()
