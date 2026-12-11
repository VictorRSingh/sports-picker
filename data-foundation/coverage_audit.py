"""Read-only data coverage audit; never contact providers or infer probabilities."""
import datetime,json,subprocess
from pathlib import Path
CACHE=Path(__file__).resolve().parent/"cache"
def query(sql):
    result=subprocess.run(["docker","exec","sports-data-db","psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","sports_owner","-d","sports_data","-c","BEGIN READ ONLY; "+sql+"; COMMIT"],capture_output=True,text=True,check=True,timeout=90)
    return json.loads(result.stdout)
def audit():
    catalog=query("SELECT coalesce(json_agg(schema_name ORDER BY schema_name),'[]') FROM sports_catalog.snapshots")
    result={"checked_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"published_snapshots":len(catalog),"nba":[]}
    for season in range(2022,2028):
        schema=f"nba_luma_{season}"
        if schema not in catalog:
            result["nba"].append({"season":season,"status":"missing"});continue
        result["nba"].append(query(f"""WITH ids AS (
        SELECT player_id FROM nba_luma_identities.players
        UNION SELECT metrics->>'nba_person_id' FROM propline_basketball_nba_players_ids.records WHERE metrics->>'nba_person_id' IS NOT NULL
        ), a AS (SELECT count(*) AS records,count(DISTINCT game_id) AS games,count(DISTINCT g.player_id) AS players,count(DISTINCT g.player_id) FILTER(WHERE ids.player_id IS NOT NULL) AS mapped_ids,min(game_date) AS first,max(game_date) AS last,count(*) FILTER(WHERE metrics->>'min' IS NULL) AS missing_minutes FROM {schema}.player_game g LEFT JOIN ids USING(player_id)),
        b AS (SELECT count(*) AS invalid_team_pairs FROM (SELECT game_id FROM {schema}.player_game GROUP BY game_id HAVING count(DISTINCT team)<>2) t)
        SELECT row_to_json(r) FROM (SELECT {season} AS season,a.*,b.*,CASE WHEN invalid_team_pairs=0 AND ({season}=2027 OR games=1230) THEN 'provider snapshot verified' ELSE 'partial' END AS status FROM a CROSS JOIN b) r"""))
    result["core"]=query("""SELECT json_agg(r ORDER BY league,season) FROM (SELECT league,season,count(*) AS games,count(*) FILTER(WHERE home_score IS NOT NULL AND away_score IS NOT NULL) AS completed,count(*) FILTER(WHERE home_score IS NULL OR away_score IS NULL) AS without_final_score,min(game_date) AS first,max(game_date) AS last FROM sports_core.games GROUP BY league,season) r""")
    result["nhl"]=query("""SELECT json_agg(r ORDER BY kind) FROM (SELECT kind,count(*) AS expected_teams,count(*) FILTER(WHERE available=1) AS available_teams FROM nhl_player_partial_private.coverage GROUP BY kind) r""")
    result["availability"]={}
    for schema in catalog:
        if schema.startswith("propline_") and schema.endswith(("_injuries","_lineups")):
            # Only known schema identifiers from a bounded allowlist.
            if schema not in {f"propline_{s}_{k}" for s in ("basketball_nba","hockey_nhl","football_nfl","baseball_mlb") for k in ("injuries","lineups")}:continue
            result["availability"][schema]=query(f"""SELECT row_to_json(r) FROM (SELECT count(*) AS records,count(*) FILTER(WHERE player_id IS NULL OR team IS NULL OR status IS NULL) AS unresolved,(SELECT max(fetched_at) FROM {schema}.source) AS fetched_at FROM {schema}.records) r""")
    return result
if __name__=="__main__":
    result=audit()
    path=CACHE/"coverage-audit.json"
    tmp=path.with_suffix(".tmp");tmp.write_text(json.dumps(result,indent=2));tmp.replace(path)
    print(json.dumps(result,indent=2))
