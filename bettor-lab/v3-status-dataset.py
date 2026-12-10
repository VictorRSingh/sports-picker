"""Offline coverage audit of externally obtained player_game_status parquet.
No fetching, database writes, predictions or archive changes.
Requires pyarrow in an existing approved Python environment.
"""
import argparse, collections, json, re
from pathlib import Path

REQUIRED=("season","game_id","team_id","player_id","played","status","reason","comment","in_box_score")
def audit(rows,season):
    counts=collections.Counter();keys=set();games=set()
    for r in rows:
        if any(k not in r for k in REQUIRED):raise ValueError("missing required status columns")
        gid,pid,team=(str(r[k]) for k in ("game_id","player_id","team_id"))
        if r["season"]!=season or not re.fullmatch(r"\d{10}",gid) or not re.fullmatch(r"[1-9]\d*",pid) or not re.fullmatch(r"[1-9]\d*",team):
            raise ValueError("invalid season or numeric identity")
        if (gid,pid) in keys:raise ValueError("duplicate player game")
        keys.add((gid,pid))
        if gid[2]!="2":continue
        games.add(gid)
        if type(r["played"]) is not bool or type(r["in_box_score"]) is not bool:raise ValueError("invalid participation flags")
        status,reason,comment=r["status"],r["reason"],r["comment"]
        if r["played"] and r["in_box_score"] and status=="played":
            category="played"
        elif not r["played"] and r["in_box_score"] and status in ("dnp","dnd","nwt","inactive") and isinstance(comment,str) and comment.strip():
            category="explicit_nonparticipation"
            if reason in ("injury","concussion_protocol","reconditioning","health_and_safety"):counts["explicit_health_related"]+=1
        elif not r["played"] and not r["in_box_score"] and status=="inactive":
            category="roster_inferred_inactive"
        else:category="unknown"
        counts[category]+=1
    return {"season":season,"regularSeasonGames":len(games),"regularSeasonRows":sum(counts[k] for k in ("played","explicit_nonparticipation","roster_inferred_inactive","unknown")),"participation":dict(counts),"scope":"offline coverage only; roster-inferred inactivity not explicit DNP; no game-date join or historical adjustment"}
def main():
    p=argparse.ArgumentParser()
    p.add_argument("season",type=int,choices=(2026,2027));p.add_argument("parquet",type=Path)
    a=p.parse_args()
    from pyarrow import parquet
    if not a.parquet.is_file() or a.parquet.stat().st_size>64*1024**2:raise ValueError("local parquet required, maximum 64 MiB")
    f=parquet.ParquetFile(a.parquet)
    if f.metadata.num_rows>100000 or not set(REQUIRED)<=set(f.schema_arrow.names):raise ValueError("unexpected dataset size or columns")
    rows=f.read(columns=list(REQUIRED)).to_pylist()
    print(json.dumps(audit(rows,a.season),indent=2))
if __name__=="__main__":main()
