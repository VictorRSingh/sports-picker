"""Frozen LUMA release identities and observed team box-score aggregation."""
import csv,hashlib,json,sqlite3,tempfile,os
from pathlib import Path
from refresh import verify
CACHE=Path(__file__).resolve().parent/"cache"
URL="https://raw.githubusercontent.com/lumahoops/NBA/main/loki/2026-27/R1/v3.3/board.csv"
SHA="9659c162c2af225a3096aac0b8d8ce8a43e8d6d165a45a05108df9dab9058da8"
def build():
    p=CACHE/"luma-loki-r1-v3.3.csv"
    if hashlib.sha256(p.read_bytes()).hexdigest()!=SHA:raise ValueError("release checksum mismatch")
    with p.open(encoding="utf-8-sig") as f:
        rows=list(csv.DictReader(f))
    names={}
    for r in rows:
        if r["pid"].isdigit() and int(r["pid"])>0 and r["name"].strip():names.setdefault(r["pid"],set()).add(r["name"])
    output=CACHE/"nba-luma-identities.sqlite"
    with tempfile.TemporaryDirectory(dir=CACHE) as d:
        db=Path(d)/output.name
        with sqlite3.connect(db) as c:
            c.executescript("CREATE TABLE source(url TEXT PRIMARY KEY,sha256 TEXT,attribution TEXT,release TEXT); CREATE TABLE players(player_id TEXT PRIMARY KEY,name TEXT NOT NULL); CREATE TABLE unresolved(player_id TEXT PRIMARY KEY,reason TEXT);")
            c.execute("INSERT INTO source VALUES(?,?,?,?)",(URL,SHA,"LUMA Basketball Research, LOKI v3.3","2026-27 R1 preseason, frozen"))
            for pid,vals in names.items():
                if len(vals)==1:c.execute("INSERT INTO players VALUES(?,?)",(pid,next(iter(vals))))
                else:c.execute("INSERT INTO unresolved VALUES(?,?)",(pid,"conflicting names in release"))
            print("verified player identities",c.execute("SELECT count(*) FROM players").fetchone()[0],flush=True)
        verify(db,output,"SELECT count(*) FROM players");os.replace(db,output)
if __name__=="__main__":build()
