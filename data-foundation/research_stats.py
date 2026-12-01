"""SP.5B starter: descriptive observations only, explicit as-of and denominators."""
import argparse,datetime,json,math,re,statistics
from coverage_audit import query
METRICS={"NFL":("passing_yards","passing_tds","attempts","completions","carries","rushing_yards","rushing_tds","targets","receptions","receiving_yards","receiving_tds"),"NBA":("pts","reb","ast","stl","blk","fg3m","tov","min")}
def summarize(rows,metric):
    valid=[];excluded={"participation":0,"missing_stat":0}
    for row in rows:
        if row["participation"]!="observed":
            excluded["participation"]+=1;continue
        v=row["metrics"].get(metric)
        if isinstance(v,bool) or not isinstance(v,(int,float)) or not math.isfinite(v):
            excluded["missing_stat"]+=1;continue
        valid.append(v)
    return {"source_rows":len(rows),"observations":len(valid),"excluded":excluded,"mean":statistics.mean(valid) if valid else None,"median":statistics.median(valid) if valid else None,"last_five_mean":statistics.mean(valid[:5]) if valid else None,"last_five_count":min(5,len(valid)),"min":min(valid) if valid else None,"max":max(valid) if valid else None}
def player_history(league,player_id,season,as_of,metric):
    if league not in METRICS or metric not in METRICS[league]:raise ValueError("unsupported league or metric")
    if not re.fullmatch(r"[0-9A-Za-z_-]{1,32}",player_id):raise ValueError("invalid source ID")
    if type(season) is not int or not 2021<=season<=2027:raise ValueError("invalid season")
    date=datetime.date.fromisoformat(as_of).isoformat()
    rows=query(f"""SELECT coalesce(json_agg(r ORDER BY game_date DESC,game_id DESC),'[]') FROM (SELECT game_id,game_date,participation,identity_status,metrics FROM sports_research.{league.lower()}_games WHERE player_id='{player_id}' AND season={season} AND game_date<'{date}') r""")
    return {"league":league,"player_id":player_id,"season":season,"as_of_exclusive":date,"metric":metric,"scope":"historical descriptive observations, not probability","identity_uncertain_rows":sum(r["identity_status"] in ("name_conflict","unresolved") for r in rows),**summarize(rows,metric)}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("league",choices=METRICS);p.add_argument("player_id");p.add_argument("season",type=int);p.add_argument("as_of");p.add_argument("metric");a=p.parse_args()
    print(json.dumps(player_history(a.league,a.player_id,a.season,a.as_of,a.metric),indent=2))
