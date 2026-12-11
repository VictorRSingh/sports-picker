"""Read-only display labels; not inputs to the historical scoring engine."""
import json,sys
from pathlib import Path
from app_projection import reader
def main(root):
    root=Path(root)
    if root.is_symlink() or not root.is_dir() or root.stat().st_mode&0o077:raise ValueError("private directory required")
    rows=reader("""SELECT coalesce(json_agg(json_build_object('id',player_id,'name',name)),'[]') FROM
      (SELECT player_id,min(name) AS name FROM sports_research.nba_games
       WHERE season=2027 AND game_date < DATE '2026-12-07' AND player_id ~ '^[0-9]+$'
       AND identity_status IN ('both','propline_only','luma_only') AND name IS NOT NULL AND btrim(name)<>''
       GROUP BY player_id HAVING count(DISTINCT name)=1) q""")
    names={r["id"]:r["name"] for r in rows if isinstance(r["id"],str) and isinstance(r["name"],str)}
    with (root/"names.json").open("x") as f:json.dump({"version":1,"scope":"current identity display metadata only; not used for historical selection", "names":names},f)
    print(json.dumps({"nameCount":len(names)}))
if __name__=="__main__":main(sys.argv[1])
