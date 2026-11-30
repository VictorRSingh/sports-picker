"""NFL snap counts and weekly roster facts; do not infer future eligibility."""
import csv,sqlite3,hashlib,datetime,math,os,tempfile
from pathlib import Path
from ingest import NFL_YEARS
from refresh import verify
CACHE=Path(__file__).resolve().parent/"cache"
def url(kind,y):
    rel,prefix=("snap_counts","snap_counts_") if kind=="snap" else ("weekly_rosters","roster_weekly_")
    return f"https://github.com/nflverse/nflverse-data/releases/download/{rel}/{prefix}{y}.csv"
def null(x):return None if x in ("","NA","NaN",None) else x
def pct(x):
    n=float(x) if null(x) is not None else None
    if n is not None and (not math.isfinite(n) or not 0<=n<=1):raise ValueError("invalid percentage")
    return n
def integer(x):
    n=int(x) if null(x) is not None else None
    if n is not None and n<0:raise ValueError("negative count")
    return n
def rows(path):
    with path.open(encoding="utf-8-sig",newline="") as f:yield from enumerate(csv.DictReader(f),2)
def build(raw=CACHE,reference=None,output=None):
    reference=reference or CACHE/"pilot.sqlite"
    output=output or CACHE/"nfl-participation.sqlite"
    with sqlite3.connect(reference) as ref:
        games={g:(y,w,p,a,h,d) for g,y,w,p,a,h,d in ref.execute("SELECT game_id,season,week,phase,away,home,game_date FROM games WHERE league='NFL' AND away_score IS NOT NULL AND home_score IS NOT NULL")}
    with tempfile.TemporaryDirectory(dir=output.parent) as d:
        db=Path(d)/output.name
        with sqlite3.connect(db) as c:
            c.executescript("""
CREATE TABLE sources(filename TEXT PRIMARY KEY,url TEXT,sha256 TEXT);
CREATE TABLE rejected(filename TEXT,row_number INTEGER,reason TEXT,PRIMARY KEY(filename,row_number));
CREATE TABLE weekly_roster(season INTEGER,week INTEGER,phase TEXT,team TEXT,gsis_id TEXT,pfr_id TEXT,name TEXT,position TEXT,depth_position TEXT,status TEXT,status_description TEXT,filename TEXT,PRIMARY KEY(season,week,phase,team,gsis_id));
CREATE TABLE snap_game(game_id TEXT,pfr_id TEXT,gsis_id TEXT,name TEXT,team TEXT,opponent TEXT,season INTEGER,week INTEGER,game_date TEXT,position TEXT,offense_snaps INTEGER,offense_pct REAL,defense_snaps INTEGER,defense_pct REAL,st_snaps INTEGER,st_pct REAL,filename TEXT,PRIMARY KEY(game_id,pfr_id,team));
CREATE INDEX roster_pfr ON weekly_roster(pfr_id);
CREATE INDEX snaps_player ON snap_game(gsis_id,game_date);
""")
            for kind in ("roster","snap"):
                for y in NFL_YEARS:
                    p=raw/f"nfl-{kind}-{y}.csv"
                    c.execute("INSERT INTO sources VALUES(?,?,?)",(p.name,url(kind,y),hashlib.sha256(p.read_bytes()).hexdigest()))
                    for i,r in rows(p):
                        try:
                            if int(r["season"])!=y:raise ValueError("season mismatch")
                            if kind=="roster":
                                if not all(null(r[k]) for k in ("gsis_id","team","game_type","week")):raise ValueError("missing roster identity")
                                c.execute("INSERT INTO weekly_roster VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",(y,int(r["week"]),r["game_type"],r["team"],r["gsis_id"],null(r["pfr_id"]),r["full_name"],r["position"],r["depth_chart_position"],r["status"],r["status_description_abbr"],p.name))
                            else:
                                season,week,phase,a,h,date=games[r["game_id"]]
                                if (season,week,phase)!=(y,int(r["week"]),r["game_type"]) or {a,h}!={r["team"],r["opponent"]} or not null(r["pfr_player_id"]):raise ValueError("game identity mismatch")
                                c.execute("INSERT INTO snap_game VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",(r["game_id"],r["pfr_player_id"],None,r["player"],r["team"],r["opponent"],y,week,date,r["position"],integer(r["offense_snaps"]),pct(r["offense_pct"]),integer(r["defense_snaps"]),pct(r["defense_pct"]),integer(r["st_snaps"]),pct(r["st_pct"]),p.name))
                        except (ValueError,KeyError,sqlite3.IntegrityError) as e:c.execute("INSERT INTO rejected VALUES(?,?,?)",(p.name,i,str(e)))
            c.execute("""UPDATE snap_game SET gsis_id=(SELECT min(gsis_id) FROM weekly_roster WHERE pfr_id=snap_game.pfr_id GROUP BY pfr_id HAVING count(DISTINCT gsis_id)=1)""")
            info=c.execute("SELECT count(*),count(gsis_id),count(DISTINCT game_id),max(game_date) FROM snap_game").fetchone()
            roster=c.execute("SELECT count(*),count(DISTINCT gsis_id) FROM weekly_roster").fetchone()
            rejected=c.execute("SELECT reason,count(*) FROM rejected GROUP BY reason").fetchall()
            print("snap rows, mapped, games, latest",info,"roster rows, players",roster,"rejected",rejected,flush=True)
        for table in ("snap_game","weekly_roster"):verify(db,output,"SELECT count(*) FROM "+table)
        os.replace(db,output)
        return {"snap_records":info[0],"mapped":info[1],"games":info[2],"latest_game_date":info[3],"roster_records":roster[0]}
if __name__=="__main__":build()
