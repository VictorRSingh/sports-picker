"""Separate normalized NFL team-game and private NHL player-game analytics snapshots."""
import csv,datetime,hashlib,json,math,sqlite3,tempfile,os
from pathlib import Path
from ingest import NFL_YEARS,NFL_FIELDS
from refresh import download,verify
CACHE=Path(__file__).resolve().parent/"cache"
TEAMS="ANA BOS BUF CAR CBJ CGY CHI COL DAL DET EDM FLA LAK MIN MTL NJD NSH NYI NYR OTT PHI PIT SEA SJS STL TBL TOR UTA VAN VGK WPG WSH".split()
NFL_METRICS=NFL_FIELDS+("passing_interceptions","sacks_suffered","def_sacks","def_interceptions","def_qb_hits","def_tackles_for_loss")
NHL_METRICS={"skaters":("icetime","I_F_goals","I_F_points","I_F_primaryAssists","I_F_secondaryAssists","I_F_shotsOnGoal","I_F_xGoals","I_F_hits","I_F_blockedShotAttempts"),"goalies":("icetime","goals","ongoal","xGoals","xOnGoal")}
def nfl_url(y):return f"https://github.com/nflverse/nflverse-data/releases/download/stats_team/stats_team_week_{y}.csv"
def nhl_url(kind,team):return f"https://moneypuck.com/moneypuck/playerData/teamPlayerGameByGame/2026/regular/{kind}/{team}.csv"
def metrics(r,fields):
    out={}
    for k in fields:
        v=r[k].strip()
        out[k]=None if v in ("","NA","NaN") else float(v)
        if out[k] is not None and not math.isfinite(out[k]):raise ValueError("nonfinite metric")
    return json.dumps(out,sort_keys=True,allow_nan=False)
def source(c,p,url):
    c.execute("INSERT INTO sources VALUES(?,?,?)",(p.name,url,hashlib.sha256(p.read_bytes()).hexdigest()))
def setup(c):
    c.executescript("CREATE TABLE sources(filename TEXT PRIMARY KEY,url TEXT,sha256 TEXT);CREATE TABLE rejected(filename TEXT,row_number INTEGER,reason TEXT,PRIMARY KEY(filename,row_number));")
def rows(p):
    with p.open(encoding="utf-8-sig",newline="") as f:yield from enumerate(csv.DictReader(f),2)
def nfl_import(raw,db):
    with sqlite3.connect(CACHE/"pilot.sqlite") as ref:
        games={g:(a,h,y,d) for g,a,h,y,d in ref.execute("SELECT game_id,away,home,season,game_date FROM games WHERE league='NFL' AND away_score IS NOT NULL AND home_score IS NOT NULL")}
    with sqlite3.connect(db) as c:
        setup(c)
        c.execute("CREATE TABLE team_game(game_id TEXT,team TEXT,opponent TEXT,season INTEGER,game_date TEXT,metrics TEXT,filename TEXT,PRIMARY KEY(game_id,team))")
        for y in NFL_YEARS:
            p=raw/f"nfl-team-{y}.csv";source(c,p,nfl_url(y))
            for i,r in rows(p):
                try:
                    a,h,season,date=games[r["game_id"]]
                    if season!=y or {a,h}!={r["team"],r["opponent_team"]}:raise ValueError("team/season mismatch")
                    c.execute("INSERT INTO team_game VALUES(?,?,?,?,?,?,?)",(r["game_id"],r["team"],r["opponent_team"],y,date,metrics(r,NFL_METRICS),p.name))
                except (KeyError,ValueError,sqlite3.IntegrityError) as e:c.execute("INSERT INTO rejected VALUES(?,?,?)",(p.name,i,str(e)))
        c.execute("CREATE INDEX team_date ON team_game(team,game_date)")
def nhl_import(raw,db,allow_partial=False):
    with sqlite3.connect(CACHE/"nhl-analytics.sqlite") as ref:
        games={(g,t):(o,d) for g,t,o,d in ref.execute("SELECT game_id,team,opponent,game_date FROM team_game WHERE season=2026")}
    with sqlite3.connect(db) as c:
        setup(c)
        c.execute("CREATE TABLE player_game(kind TEXT,game_id TEXT,player_id TEXT,name TEXT,team TEXT,opponent TEXT,game_date TEXT,position TEXT,metrics TEXT,filename TEXT,PRIMARY KEY(kind,game_id,player_id,team))")
        c.execute("CREATE TABLE coverage(kind TEXT,team TEXT,available INTEGER NOT NULL,PRIMARY KEY(kind,team))")
        for kind in NHL_METRICS:
            for team in TEAMS:
                p=raw/f"nhl-game-2026-{kind}-{team}.csv"
                c.execute("INSERT INTO coverage VALUES(?,?,?)",(kind,team,int(p.exists())))
                if not p.exists():
                    if allow_partial:continue
                    raise ValueError("incomplete NHL source set")
                source(c,p,nhl_url(kind,team))
                for i,r in rows(p):
                    if r["situation"]!="all":continue
                    try:
                        date=datetime.datetime.strptime(r["gameDate"],"%Y%m%d").date().isoformat()
                        if r["playerTeam"]!=team or not r["playerId"] or not r["name"] or games[(r["gameId"],team)]!=(r["opposingTeam"],date):raise ValueError("identity mismatch")
                        m=metrics(r,NHL_METRICS[kind])
                        if json.loads(m)["icetime"] is None or json.loads(m)["icetime"]<=0:raise ValueError("no positive ice time")
                        c.execute("INSERT INTO player_game VALUES(?,?,?,?,?,?,?,?,?,?)",(kind,r["gameId"],r["playerId"],r["name"],team,r["opposingTeam"],date,r["position"],m,p.name))
                    except (KeyError,ValueError,sqlite3.IntegrityError) as e:c.execute("INSERT INTO rejected VALUES(?,?,?)",(p.name,i,str(e)))
        c.execute("CREATE INDEX player_date ON player_game(player_id,game_date)")
def build(kind,raw=CACHE,allow_partial=False):
    name,table,func=("nfl-team.sqlite","team_game",nfl_import) if kind=="nfl" else ("nhl-player-game.sqlite","player_game",nhl_import)
    if kind=="nhl" and allow_partial:name="nhl-player-game-partial.sqlite"
    with tempfile.TemporaryDirectory(dir=CACHE) as d:
        db=Path(d)/name
        if kind=="nhl":func(raw,db,allow_partial=allow_partial)
        else:func(raw,db)
        n=verify(db,CACHE/name,f"SELECT count(*) FROM {table}")
        with sqlite3.connect(db) as c:
            info=c.execute(f"SELECT count(*),count(DISTINCT game_id),min(game_date),max(game_date) FROM {table}").fetchone()
            print(kind,info,"rejected",c.execute("SELECT count(*) FROM rejected").fetchone()[0],flush=True)
            if kind=="nhl":
                print(c.execute("SELECT kind,count(*),count(DISTINCT player_id) FROM player_game GROUP BY kind").fetchall(),flush=True)
                print("coverage",c.execute("SELECT kind,sum(available),count(*) FROM coverage GROUP BY kind").fetchall(),flush=True)
        os.replace(db,CACHE/name)
        return {"records":n,"games":info[1],"latest_game_date":info[3]}
if __name__=="__main__":
    import argparse
    p=argparse.ArgumentParser();p.add_argument("kind",choices=["nfl","nhl"]);p.add_argument("--allow-partial",action="store_true");a=p.parse_args();build(a.kind,allow_partial=a.allow_partial)
