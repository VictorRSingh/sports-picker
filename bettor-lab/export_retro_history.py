"""Read-only historical research export; no API calls or production writes."""
import json,sys,datetime as dt
from pathlib import Path
from app_projection import reader
def main(root):
    root=Path(root)
    if root.is_symlink() or not root.is_dir() or root.stat().st_mode&0o077:raise ValueError("private directory required")
    rows=reader("""SELECT coalesce(json_agg(r ORDER BY game_date,game_id,player_id,team),'[]') FROM
      (SELECT game_id,game_date::text,player_id,team,opponent,participation,identity_status,workload,
      jsonb_build_object('pts',metrics->'pts','reb',metrics->'reb','ast',metrics->'ast','fg3m',metrics->'fg3m','stl',metrics->'stl','blk',metrics->'blk') AS metrics
      FROM sports_research.nba_games WHERE season=2027 AND game_date >= DATE '2026-10-01' AND game_date < DATE '2026-12-07') r""")
    payload={"version":1,"source":"sports_research.nba_games","exportedAt":dt.datetime.now(dt.timezone.utc).isoformat(),"historyStart":"2026-10-01","endExclusive":"2026-12-07","rows":rows}
    raw=json.dumps(payload,allow_nan=False,separators=(",",":")).encode()
    if len(raw)>32*1024*1024:raise ValueError("export too large")
    with (root/"history.json").open("xb") as f:f.write(raw)
    print(json.dumps({"rows":len(rows),"dates":len({r["game_date"] for r in rows}),"games":len({r["game_id"] for r in rows}),"first":min(r["game_date"] for r in rows),"last":max(r["game_date"] for r in rows)}))
if __name__=="__main__":main(sys.argv[1])
