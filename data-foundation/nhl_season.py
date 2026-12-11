"""MoneyPuck season totals, deliberately separate from game-level records."""
import csv, hashlib, json, math, sqlite3
from pathlib import Path
CACHE=Path(__file__).resolve().parent/"cache"
KINDS={"skaters":("games_played","icetime","I_F_goals","I_F_points","I_F_primaryAssists","I_F_secondaryAssists","I_F_shotsOnGoal","I_F_xGoals","I_F_hits","I_F_blockedShotAttempts"),"goalies":("games_played","icetime","goals","ongoal","xGoals","xOnGoal")}
def url(kind):return f"https://moneypuck.com/moneypuck/playerData/seasonSummary/2026/regular/{kind}.csv"
def parse(path,kind):
    with path.open(encoding="utf-8-sig",newline="") as f:
        for r in csv.DictReader(f):
            if r["situation"]!="all":continue
            if r["season"]!="2026" or not all(r[k] for k in ("playerId","team","name")):raise ValueError("invalid identity")
            values={k:float(r[k]) if r[k].strip() else None for k in KINDS[kind]}
            if any(x is not None and (not math.isfinite(x) or x<0) for x in values.values()):raise ValueError("invalid metric")
            yield (kind,r["playerId"],r["name"],r["team"],2026,json.dumps(values,sort_keys=True))
def load(cache=CACHE,db=None):
    db=db or cache/"nhl-season.sqlite"
    with sqlite3.connect(db) as c:
        c.execute("CREATE TABLE IF NOT EXISTS season_totals (kind TEXT,player_id TEXT,name TEXT,team TEXT,season INTEGER,metrics TEXT,PRIMARY KEY(kind,player_id,team,season))")
        c.execute("CREATE TABLE IF NOT EXISTS sources (kind TEXT PRIMARY KEY,url TEXT,sha256 TEXT,attribution TEXT)")
        c.execute("DELETE FROM season_totals")
        for kind in KINDS:
            path=cache/f"nhl-2026-{kind}.csv";rows=list(parse(path,kind))
            if len(rows)<10:raise ValueError("unexpectedly empty feed")
            c.executemany("INSERT INTO season_totals VALUES(?,?,?,?,?,?)",rows)
            c.execute("INSERT OR REPLACE INTO sources VALUES(?,?,?,?)",(kind,url(kind),hashlib.sha256(path.read_bytes()).hexdigest(),"MoneyPuck.com — private non-commercial analytics"))
        assert c.execute("PRAGMA integrity_check").fetchone()[0]=="ok"
        print("NHL season totals:",c.execute("SELECT kind,count(*) FROM season_totals GROUP BY kind").fetchall(),flush=True)
if __name__=="__main__":load()
