"""MoneyPuck team-game analytics, isolated from sportsbook and recommendation workflows."""
import csv, datetime, hashlib, math, sqlite3
from pathlib import Path
CACHE=Path(__file__).resolve().parent/"cache"
SOURCE="https://moneypuck.com/moneypuck/playerData/careers/gameByGame/all_teams.csv"
CREDIT="MoneyPuck.com"
FIELDS=("goalsFor","goalsAgainst","shotsOnGoalFor","shotsOnGoalAgainst","xGoalsFor","xGoalsAgainst","shotAttemptsFor","shotAttemptsAgainst","highDangerShotsFor","highDangerShotsAgainst")
def normalized(r):
    if r["situation"]!="all":return None
    game,team,opponent=r["gameId"],r["team"],r["opposingTeam"]
    venue=r["home_or_away"]
    if not all((game,team,opponent)) or team==opponent or venue not in ("HOME","AWAY"):raise ValueError("invalid identity")
    values=tuple(float(r[k]) if r[k].strip() else None for k in FIELDS)
    if any(v is not None and (not math.isfinite(v) or v<0) for v in values):raise ValueError("invalid metric")
    return (game,team,opponent,int(r["season"]),datetime.datetime.strptime(r["gameDate"],"%Y%m%d").date().isoformat(),venue,*values)
def load(path,db):
    with sqlite3.connect(db) as c:
        c.execute("CREATE TABLE IF NOT EXISTS source (url TEXT PRIMARY KEY, sha256 TEXT NOT NULL, attribution TEXT NOT NULL, usage TEXT NOT NULL)")
        c.execute("CREATE TABLE IF NOT EXISTS team_game (game_id TEXT,team TEXT,opponent TEXT,season INTEGER,game_date TEXT,venue TEXT,"+",".join(k+" REAL" for k in FIELDS)+",PRIMARY KEY(game_id,team))")
        c.execute("CREATE INDEX IF NOT EXISTS team_date ON team_game(team,game_date)")
        c.execute("CREATE TABLE IF NOT EXISTS rejected (row_number INTEGER PRIMARY KEY, reason TEXT NOT NULL)")
        c.execute("DELETE FROM team_game")
        c.execute("DELETE FROM rejected")
        with path.open(newline="",encoding="utf-8-sig") as f:
            for i,r in enumerate(csv.DictReader(f),2):
                try:row=normalized(r)
                except (ValueError,KeyError) as exc:
                    c.execute("INSERT INTO rejected VALUES (?,?)",(i,str(exc)));continue
                if row is not None:c.execute("INSERT INTO team_game VALUES ("+",".join("?" for _ in row)+")",row)
        c.execute("INSERT OR REPLACE INTO source VALUES(?,?,?,?)",(SOURCE,hashlib.sha256(path.read_bytes()).hexdigest(),CREDIT,"private non-commercial sports analytics only; separate from betting workflows pending rights review"))
        print("team-game records:",c.execute("SELECT count(*) FROM team_game").fetchone()[0])
        print("coverage:",c.execute("SELECT min(season),max(season),min(game_date),max(game_date),count(DISTINCT game_id) FROM team_game").fetchone())
        print("rejected:",c.execute("SELECT reason,count(*) FROM rejected GROUP BY reason").fetchall())
        print("integrity:",c.execute("PRAGMA integrity_check").fetchone()[0])
if __name__=="__main__":load(CACHE/"nhl-moneypuck-teams.csv",CACHE/"nhl-analytics.sqlite")
