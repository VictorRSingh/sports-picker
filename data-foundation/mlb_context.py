"""Retrosheet historical team-game context; no network requests."""
import csv,datetime,io,json,os,sqlite3,tempfile,zipfile
from pathlib import Path
from availability import digest
from refresh import verify
CACHE=Path(__file__).resolve().parent/"cache"
FIELDS="b_pa b_ab b_r b_h b_d b_t b_hr b_rbi b_w b_k b_sb p_ipouts p_bfp p_h p_hr p_r p_er p_w p_k d_e lob".split()
def date(s):return datetime.datetime.strptime(s,"%Y%m%d").date().isoformat()
def build():
    dest=CACHE/"mlb-context.sqlite"
    with tempfile.TemporaryDirectory(dir=CACHE) as d:
        db=Path(d)/dest.name
        with sqlite3.connect(CACHE/"pilot.sqlite") as core,sqlite3.connect(db) as c:
            games={g:(home,away,dt) for g,home,away,dt in core.execute("SELECT game_id,home,away,game_date FROM games WHERE league='MLB'")}
            c.executescript("CREATE TABLE source(season INTEGER PRIMARY KEY,url TEXT,sha256 TEXT,attribution TEXT); CREATE TABLE team_game(game_id TEXT,team TEXT,opponent TEXT,season INTEGER,game_date TEXT,home INTEGER,starting_pitcher TEXT,metrics TEXT NOT NULL,PRIMARY KEY(game_id,team)); CREATE TABLE starting_batter(game_id TEXT,team TEXT,slot INTEGER,player_id TEXT,PRIMARY KEY(game_id,team,slot)); CREATE TABLE game_context(game_id TEXT PRIMARY KEY,season INTEGER,game_date TEXT,site TEXT,metrics TEXT NOT NULL);")
            for y in range(2021,2026):
                p=CACHE/f"mlb-{y}.zip"
                c.execute("INSERT INTO source VALUES(?,?,?,?)",(y,f"https://www.retrosheet.org/downloads/{y}/{y}csvs.zip",digest(p),"The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at www.retrosheet.org."))
                with zipfile.ZipFile(p) as z:
                    with z.open(f"{y}teamstats.csv") as f:
                        for r in csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig")):
                            gid,t,opp=r["gid"],r["team"],r["opp"]
                            dt=date(r["date"]);home,away,expected=games[gid]
                            if {t,opp}!={home,away} or t==opp or dt!=expected or r["stattype"]!="value" or not r["start_f1"]:raise ValueError("invalid team game")
                            stats={k:int(r[k]) if r[k]!="" else None for k in FIELDS}
                            if any(v is not None and v<0 for v in stats.values()):raise ValueError("negative count")
                            c.execute("INSERT INTO team_game VALUES(?,?,?,?,?,?,?,?)",(gid,t,opp,y,dt,int(t==home),r["start_f1"],json.dumps(stats)))
                            lineup=[r[f"start_l{i}"] for i in range(1,10)]
                            if not all(lineup) or len(set(lineup))!=9:raise ValueError("invalid batting order")
                            c.executemany("INSERT INTO starting_batter VALUES(?,?,?,?)",[(gid,t,i,player) for i,player in enumerate(lineup,1)])
                    with z.open(f"{y}gameinfo.csv") as f:
                        for r in csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig")):
                            gid=r["gid"];dt=date(r["date"]);home,away,expected=games[gid]
                            if (r["hometeam"],r["visteam"],dt)!=(home,away,expected):raise ValueError("invalid game context")
                            metrics={k:r[k] or None for k in ("starttime","daynight","innings","attendance","fieldcond","precip","sky","temp","winddir","windspeed","umphome","gametype")}
                            c.execute("INSERT INTO game_context VALUES(?,?,?,?,?)",(gid,y,dt,r["site"],json.dumps(metrics)))
            if c.execute("SELECT count(*) FROM team_game").fetchone()[0]!=2*len(games):raise ValueError("team coverage")
            if c.execute("SELECT count(*) FROM game_context").fetchone()[0]!=len(games):raise ValueError("game coverage")
            if c.execute("SELECT count(*) FROM starting_batter").fetchone()[0]!=18*len(games):raise ValueError("lineup coverage")
            print("games",len(games),"team rows",2*len(games),"batting starters",18*len(games),flush=True)
        verify(db,dest,"SELECT count(*) FROM team_game");os.replace(db,dest)
if __name__=="__main__":build()
