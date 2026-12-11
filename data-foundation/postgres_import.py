"""Publish validated pilot snapshots to isolated local PostgreSQL atomically."""
import csv,fcntl,hashlib,sqlite3,subprocess,tempfile
from pathlib import Path
CACHE=Path(__file__).resolve().parent/"cache"
SOURCES={
 "nfl_pbp":("nfl-pbp.sqlite","nflverse / nflfastR","source attribution and dataset-specific terms apply"),
 "nhl_season_pack":("nhl-season-pack.sqlite","Data: PuckAPI (puckapi.com)","completed 2025-26 season; derived use permitted; attribution required; no raw redistribution"),
 "mlb_context":("mlb-context.sqlite","Retrosheet","historical box scores, starting lineups and venue/weather; attribution required"),
 "nfl_injuries":("nfl-injuries.sqlite","nflverse","historical and current injury reports; source terms apply; not live status"),
 "mlb_identities":("mlb-identities.sqlite","Retrosheet","attribution required"),
 "nba_luma_identities":("nba-luma-identities.sqlite","LUMA Basketball Research, LOKI v3.3","CC BY 4.0 frozen release; identity crosswalk only"),
 "nba_season_pack":("nba-season-pack.sqlite","Data: DunkAPI (dunkapi.com)","completed 2025-26 season; attribution required; no raw redistribution"),
 "mlb_season_pack":("mlb-season-pack.sqlite","Data: FastballAPI (fastballapi.com)","completed 2026 season; attribution required; no raw redistribution"),
 "sports_core":("pilot.sqlite","nflverse / Retrosheet","source-specific attribution; no redistribution without review"),
 "nfl_team":("nfl-team.sqlite","nflverse","CC BY 4.0 subject to dataset-specific terms"),
 "nfl_participation":("nfl-participation.sqlite","nflverse / PFR via nflverse","CC BY 4.0 subject to dataset-specific terms"),
 "nhl_team_private":("nhl-analytics.sqlite","MoneyPuck.com","private non-commercial analytics only"),
 "nhl_season_private":("nhl-season.sqlite","MoneyPuck.com","private non-commercial analytics only"),
 "nhl_player_partial_private":("nhl-player-game-partial.sqlite","MoneyPuck.com","partial coverage; private non-commercial analytics only"),
}
def ident(s):return '"'+s.replace('"','""')+'"'
def literal(s):return "'"+s.replace("'","''")+"'"
def pgtype(name,typ):
    if name=="metrics":return "jsonb"
    if name=="game_date":return "date"
    return {"INTEGER":"bigint","REAL":"double precision","TEXT":"text"}.get(typ.upper(),"text")
def sql_export(out):
    out.write("BEGIN;\nSET LOCAL statement_timeout='15min';\nCREATE SCHEMA IF NOT EXISTS sports_catalog;\nREVOKE ALL ON SCHEMA sports_catalog FROM PUBLIC;\nCREATE TABLE IF NOT EXISTS sports_catalog.snapshots (schema_name text PRIMARY KEY, file_name text NOT NULL, sha256 text NOT NULL, attribution text NOT NULL, usage_scope text NOT NULL, imported_at timestamptz NOT NULL DEFAULT now());\n")
    for schema,(filename,credit,usage) in SOURCES.items():
        p=CACHE/filename
        if not p.exists():raise FileNotFoundError(p)
        with sqlite3.connect(f"file:{p}?mode=ro",uri=True) as c:
            if c.execute("PRAGMA integrity_check").fetchone()[0]!="ok":raise ValueError("invalid snapshot "+filename)
            out.write(f"CREATE SCHEMA IF NOT EXISTS {ident(schema)};\nREVOKE ALL ON SCHEMA {ident(schema)} FROM PUBLIC;\n")
            tables=[r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid")]
            names=[ident(schema)+"."+ident(t) for t in tables]
            for t,full in zip(tables,names):
                cols=c.execute("PRAGMA table_info("+ident(t)+")").fetchall()
                defs=[ident(n)+" "+pgtype(n,typ)+(" NOT NULL" if required or pk else "") for _,n,typ,required,_,pk in cols]
                keys=sorted((pk,n) for _,n,_,_,_,pk in cols if pk)
                if keys:defs.append("PRIMARY KEY ("+",".join(ident(n) for _,n in keys)+")")
                if schema=="sports_core" and t=="games":defs.append("FOREIGN KEY(source) REFERENCES sports_core.sources(id)")
                if schema=="sports_core" and t=="player_stats":defs.extend(["FOREIGN KEY(source) REFERENCES sports_core.sources(id)","FOREIGN KEY(league,game_id) REFERENCES sports_core.games(league,game_id)","FOREIGN KEY(league,player_id) REFERENCES sports_core.players(league,player_id)"])
                out.write(f"CREATE TABLE IF NOT EXISTS {full} ("+",".join(defs)+");\n")
            out.write("TRUNCATE "+",".join(names)+";\n")
            for t,full in zip(tables,names):
                out.write(f"COPY {full} FROM STDIN WITH (FORMAT csv, NULL '\\N');\n")
                writer=csv.writer(out,lineterminator="\n")
                count=0
                for row in c.execute("SELECT * FROM "+ident(t)):
                    if any(v=="\\N" for v in row):raise ValueError("reserved null sentinel")
                    writer.writerow(["\\N" if v is None else v for v in row]);count+=1
                out.write("\\.\n")
                out.write(f"DO $$ BEGIN IF (SELECT count(*) FROM {full}) <> {count} THEN RAISE EXCEPTION 'count mismatch'; END IF; END $$;\n")
                print(schema,t,count,flush=True)
            for t,full in zip(tables,names):
                for index, in c.execute("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name=? AND sql IS NOT NULL",(t,)):
                    cols=[r[2] for r in c.execute("PRAGMA index_info("+ident(index)+")")]
                    if cols and all(cols):out.write(f"CREATE INDEX IF NOT EXISTS {ident(index)} ON {full} ("+",".join(ident(n) for n in cols)+");\n")
            with p.open("rb") as f:digest=hashlib.file_digest(f,"sha256").hexdigest()
            values=",".join(literal(x) for x in (schema,filename,digest,credit,usage))
            out.write(f"INSERT INTO sports_catalog.snapshots(schema_name,file_name,sha256,attribution,usage_scope) VALUES({values}) ON CONFLICT(schema_name) DO UPDATE SET file_name=excluded.file_name,sha256=excluded.sha256,attribution=excluded.attribution,usage_scope=excluded.usage_scope,imported_at=now();\n")
    out.write("COMMIT;\n")
def main():
    with (CACHE/".refresh.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        with tempfile.TemporaryFile(mode="w+",encoding="utf-8",newline="",dir=CACHE) as f:
            sql_export(f);f.flush();f.seek(0)
            subprocess.run(["docker","exec","-i","sports-data-db","psql","-X","-v","ON_ERROR_STOP=1","-U","sports_owner","-d","sports_data"],stdin=f,check=True)
if __name__=="__main__":main()
