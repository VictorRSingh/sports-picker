"""Stage only the current-season public nflverse play-by-play release."""
import os,sqlite3,tempfile
from pathlib import Path
import nfl_pbp,refresh
CACHE=refresh.CACHE
URL="https://github.com/nflverse/nflverse-data/releases/download/pbp/play_by_play_2026.csv.gz"
def season_counts(path):
    with sqlite3.connect(path) as c:
        return dict(c.execute("SELECT season,count(*) FROM play GROUP BY season"))
def validate(old,new,core):
    before=season_counts(old);after=season_counts(new)
    if set(after)!=set(range(2021,2027)):raise ValueError("incomplete season coverage")
    for year in range(2021,2026):
        if before.get(year)!=after[year]:raise ValueError("closed season count changed")
    if after[2026]<before[2026]:raise ValueError("current season row count decreased")
    with sqlite3.connect(new) as c:
        latest=c.execute("SELECT max(game_date) FROM play WHERE season=2026").fetchone()[0]
        actual={r[0] for r in c.execute("SELECT DISTINCT game_id FROM play WHERE season=2026")}
    with sqlite3.connect(old) as c:
        previous=c.execute("SELECT max(game_date) FROM play WHERE season=2026").fetchone()[0]
        prior={r[0] for r in c.execute("SELECT DISTINCT game_id FROM play WHERE season=2026")}
    if latest<previous or not prior.issubset(actual):raise ValueError("current game coverage regressed")
    with sqlite3.connect(core) as c:
        completed={r[0] for r in c.execute("SELECT game_id FROM games WHERE league='NFL' AND season=2026 AND home_score IS NOT NULL AND away_score IS NOT NULL")}
    if not actual.issubset(completed):raise ValueError("play data references non-final or unknown games")
    return {"records":sum(after.values()),"current_records":after[2026],"current_games":len(actual),"completed_games":len(completed),"missing_completed_games":len(completed-actual),"latest_game_date":latest}
def stage_refresh(cache=CACHE,offline=False):
    # Caller holds the shared refresh lock. Offline mode is validation only.
    old=cache/"nfl-pbp.sqlite"
    with tempfile.TemporaryDirectory(dir=cache,prefix="pbp-refresh-") as d:
        stage=Path(d)
        os.link(cache/"pilot.sqlite",stage/"pilot.sqlite")
        for y in range(2021,2027):
            name=f"nfl-pbp-{y}.csv.gz"
            if y==2026 and not offline:refresh.download(URL,stage/name,100*1024**2)
            else:os.link(cache/name,stage/name)
        nfl_pbp.build(stage)
        result=validate(old,stage/old.name,stage/"pilot.sqlite")
        if not offline:
            os.replace(stage/"nfl-pbp-2026.csv.gz",cache/"nfl-pbp-2026.csv.gz")
            os.replace(stage/old.name,old)
        return result
if __name__=="__main__":
    import argparse,fcntl,json
    p=argparse.ArgumentParser();p.add_argument("--offline",action="store_true",required=True);p.parse_args()
    with (CACHE/".refresh.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        print(json.dumps(stage_refresh(offline=True)),flush=True)
