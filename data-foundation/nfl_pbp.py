"""Validated play-level context from nflverse. Preserve nulls and signed statistics."""
import csv,gzip,hashlib,json,math,os,sqlite3,tempfile
from pathlib import Path
from refresh import verify
CACHE=Path(__file__).resolve().parent/"cache"
NUM="qtr down ydstogo yardline_100 game_seconds_remaining score_differential yards_gained rush_attempt pass_attempt complete_pass sack qb_scramble qb_kneel qb_spike interception pass_touchdown rush_touchdown penalty play_deleted air_yards yards_after_catch passing_yards receiving_yards rushing_yards epa success".split()
TEXT="play_type pass_location pass_length run_location run_gap".split()
def val(v):
    if v in (None,"","NA"):return None
    n=float(v)
    if not math.isfinite(n):raise ValueError("nonfinite statistic")
    return int(n) if n.is_integer() else n
def nullable(v):return None if v in (None,"","NA") else v
def build(cache=CACHE):
    dest=cache/"nfl-pbp.sqlite"
    with tempfile.TemporaryDirectory(dir=cache) as d:
        db=Path(d)/dest.name
        with sqlite3.connect(cache/"pilot.sqlite") as core,sqlite3.connect(db) as c:
            games={r[0]:r[1:] for r in core.execute("SELECT game_id,season,week,game_date,home,away FROM games WHERE league='NFL'")}
            c.executescript("CREATE TABLE source(season INTEGER PRIMARY KEY,url TEXT,sha256 TEXT,raw_rows INTEGER); CREATE TABLE play(game_id TEXT,play_id INTEGER,season INTEGER,week INTEGER,game_date TEXT,offense TEXT,defense TEXT,passer_id TEXT,rusher_id TEXT,receiver_id TEXT,metrics TEXT NOT NULL,PRIMARY KEY(game_id,play_id)); CREATE TABLE rejected(season INTEGER,row_number INTEGER,reason TEXT,PRIMARY KEY(season,row_number));")
            for y in range(2021,2027):
                p=cache/f"nfl-pbp-{y}.csv.gz"
                with p.open("rb") as f:sha=hashlib.file_digest(f,"sha256").hexdigest()
                count=0
                with gzip.open(p,"rt",encoding="utf-8-sig") as f:
                    reader=csv.DictReader(f)
                    required=set(NUM+TEXT+"game_id play_id season week game_date home_team away_team posteam defteam passer_player_id rusher_player_id receiver_player_id".split())
                    if not required.issubset(reader.fieldnames or []):raise ValueError("missing source fields")
                    for i,r in enumerate(reader,2):
                        count+=1
                        try:
                            gid=r["game_id"];playid=int(r["play_id"]);off=nullable(r["posteam"]);deff=nullable(r["defteam"])
                            if gid not in games or games[gid]!=(y,int(r["week"]),r["game_date"],r["home_team"],r["away_team"]) or int(r["season"])!=y:raise ValueError("schedule mismatch")
                            teams={r["home_team"],r["away_team"]}
                            if (off is not None and off not in teams) or (deff is not None and deff not in teams) or (off and off==deff):raise ValueError("team mismatch")
                            m={k:val(r[k]) for k in NUM};m.update({k:nullable(r[k]) for k in TEXT})
                            c.execute("INSERT INTO play VALUES(?,?,?,?,?,?,?,?,?,?,?)",(gid,playid,y,int(r["week"]),r["game_date"],off,deff,nullable(r["passer_player_id"]),nullable(r["rusher_player_id"]),nullable(r["receiver_player_id"]),json.dumps(m,allow_nan=False)))
                        except (ValueError,sqlite3.IntegrityError) as e:c.execute("INSERT INTO rejected VALUES(?,?,?)",(y,i,str(e)))
                c.execute("INSERT INTO source VALUES(?,?,?,?)",(y,f"https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_{y}.csv.gz",sha,count))
                accepted=c.execute("SELECT count(*),count(DISTINCT game_id) FROM play WHERE season=?",(y,)).fetchone()
                rejected=c.execute("SELECT count(*) FROM rejected WHERE season=?",(y,)).fetchone()[0]
                if accepted[0]+rejected!=count or accepted[0]<count*.99:raise ValueError("coverage threshold failed")
                print(y,"raw",count,"accepted",accepted,"rejected",rejected,flush=True)
            c.execute("CREATE INDEX play_defense ON play(defense,season,game_date)")
            c.execute("CREATE INDEX play_receiver ON play(receiver_id,game_date)")
            c.execute("CREATE INDEX play_rusher ON play(rusher_id,game_date)")
        verify(db,dest,"SELECT count(*) FROM play");os.replace(db,dest)
    return {"records":count_plays(dest)}
def count_plays(path):
    with sqlite3.connect(path) as c:return c.execute("SELECT count(*) FROM play").fetchone()[0]
if __name__=="__main__":build()
