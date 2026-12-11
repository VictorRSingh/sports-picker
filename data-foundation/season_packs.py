"""Licensed free season packs. No game-level player rows inferred from totals."""
import csv,datetime,hashlib,io,json,os,sqlite3,tempfile,zipfile
from pathlib import Path
from refresh import verify
CACHE=Path(__file__).resolve().parent/"cache"
PACKS={"nhl":("puckapi",("games","goalies","skaters","standings")),"nba":("dunkapi",("games","players","standings","teams","xpts")),"mlb":("fastballapi",("games","batting","pitching","standings","teams"))}
def load(league):
    provider,kinds=PACKS[league];p=CACHE/f"{provider}-season-pack.zip"
    url=f"https://github.com/sports-data-hq/{provider}-mcp/releases/download/season-pack/{provider}-season-pack.zip"
    if league=="nhl":url="https://github.com/PuckAPI/mcp/releases/download/season-pack/puckapi-season-pack.zip"
    out=CACHE/f"{league}-season-pack.sqlite"
    with tempfile.TemporaryDirectory(dir=CACHE) as d:
        db=Path(d)/out.name
        with sqlite3.connect(db) as c,zipfile.ZipFile(p) as z:
            c.execute("CREATE TABLE source(url TEXT PRIMARY KEY,sha256 TEXT NOT NULL,attribution TEXT NOT NULL,license_text TEXT NOT NULL)")
            license=z.read("DATA-LICENSE.md").decode()
            if "train and test models" not in license or "credit" not in license:raise ValueError("license changed")
            c.execute("INSERT INTO source VALUES(?,?,?,?)",(url,hashlib.sha256(p.read_bytes()).hexdigest(),("Data: PuckAPI (puckapi.com)" if league=="nhl" else f"Data: {provider.capitalize()} ({provider}.com)"),license))
            c.execute("CREATE TABLE records(category TEXT NOT NULL,row_number INTEGER NOT NULL,season INTEGER NOT NULL,game_date TEXT,team TEXT,player TEXT,metrics TEXT NOT NULL,PRIMARY KEY(category,row_number))")
            for kind in kinds:
                n=f"{provider}-{league}-2025-2026-{kind}.csv" if league=="nhl" else f"{provider}-{league}-2026-{kind}.csv"
                with z.open(n) as f:
                    for i,r in enumerate(csv.DictReader(io.TextIOWrapper(f,encoding="utf-8-sig")),2):
                        if r["league"]!=league or r["season"]!=("20252026" if league=="nhl" else "2026"):raise ValueError("season or league mismatch")
                        date=None
                        if kind=="games":
                            date=datetime.date.fromisoformat(r["date"]).isoformat()
                            if not r["home_team"] or not r["away_team"] or r["home_team"]==r["away_team"]:raise ValueError("invalid matchup")
                        # Source lacks stable IDs. Preserve doubleheaders, don't merge names or fabricate player/game joins.
                        c.execute("INSERT INTO records VALUES(?,?,?,?,?,?,?)",(kind,i,2026,date,r.get("team"),r.get("player") or r.get("pitcher") or r.get("goalie"),json.dumps({k:v if v!="" else None for k,v in r.items()},sort_keys=True)))
            c.execute("CREATE INDEX category_player ON records(category,player)")
            c.execute("CREATE INDEX category_date ON records(category,game_date)")
            print(league,c.execute("SELECT category,count(*) FROM records GROUP BY category").fetchall(),c.execute("SELECT min(game_date),max(game_date) FROM records").fetchone(),flush=True)
        verify(db,out,"SELECT count(*) FROM records")
        os.replace(db,out)
if __name__=="__main__":
    for league in PACKS:load(league)
