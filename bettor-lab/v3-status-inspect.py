"""Read-only inspection of the six downloaded parquet files and manifest."""
import argparse,collections,hashlib,json
from pathlib import Path
from pyarrow import parquet
def inspect(root):
    manifest=json.loads((root/"manifest.json").read_text())
    expected={(s,d) for s in (2026,2027) for d in ("player_game_status","games","team_seasons")}
    records=manifest["files"]
    if len(records)!=6 or {(r["season"],r["dataset"]) for r in records}!=expected:raise ValueError("unexpected manifest")
    result={}
    for rec in records:
        s,d=rec["season"],rec["dataset"]
        filename=f"{d}-{s}.parquet"
        if rec["file"]!=filename:raise ValueError("unexpected filename")
        f=root/filename
        if f.is_symlink() or not f.is_file() or f.stat().st_size>64*1024**2:raise ValueError("invalid file")
        raw=f.read_bytes()
        if hashlib.sha256(raw).hexdigest()!=rec["sha256"] or len(raw)!=rec["bytes"]:raise ValueError("file integrity mismatch")
        pf=parquet.ParquetFile(f)
        if pf.metadata.num_rows!=rec["rows"] or pf.metadata.num_rows>100000 or pf.schema_arrow.names!=rec["columns"]:raise ValueError("manifest/schema mismatch")
        cols={"games":["game_type","game_id","game_date"],"player_game_status":["game_id","played","status","reason","comment","in_box_score"],"team_seasons":["is_nba","nba_abbrev"]}[d]
        rows=pf.read(columns=cols).to_pylist()
        info={"rows":len(rows),"types":{c:str(pf.schema_arrow.field(c).type) for c in cols}}
        if d=="games":
            info["gameTypes"]=dict(collections.Counter(str(r["game_type"]) for r in rows))
            info["gameIdPrefixes"]=dict(collections.Counter(str(r["game_id"]).zfill(10)[:3] for r in rows))
        elif d=="player_game_status":
            regular=[r for r in rows if str(r["game_id"]).zfill(10).startswith("002")]
            info["regularSeasonRows"]=len(regular)
            info["statusCounts"]=dict(collections.Counter(str(r["status"]) for r in regular))
            info["participationGroups"]={str(k):v for k,v in collections.Counter((r["played"],r["in_box_score"],r["status"],bool(r["comment"])) for r in regular).items()}
            info["nonplayingReasons"]=dict(collections.Counter(str(r["reason"]) for r in regular if r["played"] is False))
        else:
            info["nbaTeams"]=sorted(str(r["nba_abbrev"]) for r in rows if r["is_nba"] is True)
        result[f"{d}-{s}"]=info
    return result
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("root",type=Path);a=p.parse_args()
    print(json.dumps(inspect(a.root),indent=2))
