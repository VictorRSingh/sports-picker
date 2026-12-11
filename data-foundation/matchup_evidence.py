"""Private SP.5H roster evidence enumeration; no market ranking or live probability."""
import argparse,collections,csv,datetime,hashlib,json,re
from pathlib import Path
from coverage_audit import query
from research_evidence import evidence,workload
CACHE=Path(__file__).resolve().parent/"cache"
SPORTS={"NBA":"basketball_nba","NFL":"football_nfl"}
NBA_METRICS=("pts","reb","ast","fg3m","stl","blk")
NFL_METRICS={"QB":("passing_yards","passing_tds","attempts","rushing_yards","carries"),"RB":("rushing_yards","carries","receiving_yards","receptions","targets"),"FB":("rushing_yards","carries","receiving_yards","receptions","targets"),"WR":("receiving_yards","receptions","targets","receiving_tds"),"TE":("receiving_yards","receptions","targets","receiving_tds")}
def stable_id(v):
    return isinstance(v,str) and re.fullmatch(r"[A-Za-z0-9_-]{1,32}",v) is not None
def exact_crosswalk(pairs):
    forward=collections.defaultdict(set);reverse=collections.defaultdict(set)
    for source,target in pairs:
        if isinstance(source,str) and re.fullmatch(r"(?:espn|nba):[0-9]+",source) and stable_id(target):
            forward[source].add(target);reverse[target].add(source)
    return {s:next(iter(t)) for s,t in forward.items() if len(t)==1 and len(reverse[next(iter(t))])==1}
def nfl_crosswalk(path):
    with path.open(newline="",encoding="utf-8-sig") as f:
        pairs=[("espn:"+r["espn_id"],r["gsis_id"]) for r in csv.DictReader(f) if re.fullmatch(r"[0-9]+",r["espn_id"]) and re.fullmatch(r"[0-9]+-[0-9]+",r["gsis_id"])]
    return exact_crosswalk(pairs)
def snapshot(league,event_id,reader=None):
    reader=reader or query
    if league not in SPORTS or not isinstance(event_id,str) or not re.fullmatch(r"[0-9]{1,24}",event_id):raise ValueError("unsupported league or invalid provider event ID")
    schema="propline_"+SPORTS[league]+"_lineups"
    injury="propline_"+SPORTS[league]+"_injuries"
    return reader(f"""SELECT json_build_object('source',(SELECT row_to_json(s) FROM {schema}.source s),
    'injury_source',(SELECT row_to_json(s) FROM {injury}.source s),
    'players',coalesce((SELECT json_agg(r ORDER BY r.team,r.player_id,r.row_number) FROM
       (SELECT row_number,event_id,player_id,team,name,status,role,metrics FROM {schema}.records WHERE event_id='{event_id}') r),'[]'),
    'injuries',coalesce((SELECT json_agg(i) FROM (SELECT player_id,team,status,metrics->>'official_status' AS official_status FROM {injury}.records WHERE player_id IN (SELECT player_id FROM {schema}.records WHERE event_id='{event_id}')) i),'[]'))""")
def parse_event(s):
    players=s["players"]
    if not players:raise ValueError("event absent from saved snapshot")
    dates={r["metrics"].get("game_date") for r in players}
    teams={r["team"] for r in players}
    if len(dates)!=1 or None in dates or len(teams)!=2 or not all(stable_id(t) for t in teams):raise ValueError("inconsistent event")
    date=datetime.date.fromisoformat(next(iter(dates))).isoformat()
    if len({(r["player_id"],r["team"]) for r in players})!=len(players) or len({r["player_id"] for r in players})!=len(players):raise ValueError("duplicate or ambiguous roster identity")
    return date,sorted(teams)
def get_history(league,season,date,mapped,reader=None):
    reader=reader or query
    ids=sorted(set(mapped.values()))
    if not ids:return []
    if not all(stable_id(i) for i in ids):raise ValueError("invalid mapped IDs")
    joined=",".join("'"+i+"'" for i in ids)
    return reader(f"""SELECT coalesce(json_agg(r ORDER BY game_date DESC,game_id DESC),'[]') FROM
      (SELECT player_id,game_id,game_date,team,opponent,participation,identity_status,workload,metrics FROM sports_research.{league.lower()}_games
      WHERE season={season} AND game_date<'{date}' AND player_id IN ({joined})) r""")
def freshness(source,now):
    if not source or not source.get("fetched_at"):return {"state":"unknown"}
    ts=datetime.datetime.fromisoformat(source["fetched_at"].replace("Z","+00:00"))
    age=(now-ts).total_seconds()/60
    return {"fetched_at":ts.isoformat(),"age_minutes":round(age,1),"state":"future_timestamp" if age<0 else "stale" if age>60 else "recent_fetch_unconfirmed"}
def roster_report(league,s,mapping,rows,now):
    date,teams=parse_event(s)
    history=collections.defaultdict(list)
    for r in rows:
        if r["game_date"]>=date:raise ValueError("history cutoff violated")
        history[(r["player_id"],r["team"])].append(r)
    for records in history.values():records.sort(key=lambda r:(r["game_date"],r["game_id"]),reverse=True)
    injuries=collections.defaultdict(list)
    for i in s["injuries"]:injuries[(i["player_id"],i["team"])].append({"normalized_status":i["status"],"official_status":i["official_status"]})
    players=[]
    for r in s["players"]:
        provider_id=r["player_id"];pid=mapping.get(provider_id);pos=r["metrics"].get("position")
        records=history[(pid,r["team"])] if pid else []
        metric_names=NBA_METRICS if league=="NBA" else NFL_METRICS.get(pos,())
        perf={m:evidence(records,m) for m in metric_names} if pid else {}
        n=max((x["season"]["n"] for x in perf.values()),default=0)
        state="unmapped_identity" if not pid else "unsupported_position" if not metric_names else "no_eligible_history" if n==0 else "descriptive_only"
        reports=injuries[(provider_id,r["team"])]
        players.append({"provider_player_id":provider_id,"historical_player_id":pid,"provider_name":r["name"],"team":r["team"],"position":pos,"source_role":r["role"],"source_lineup_status":r["status"],"research_state":state,"history_rows":len(records),"max_metric_observations":n,"injury_reports":reports,"injury_interpretation":"source_reports_only" if reports else "unknown_not_reported","performance":perf,"workload":workload(records,league) if pid and metric_names else None})
    coverage={}
    for team in teams:
        members=[p for p in players if p["team"]==team]
        coverage[team]={"listed":len(members),"starter_only":all(p["source_role"]=="starter" for p in members),"mapped":sum(p["historical_player_id"] is not None for p in members),"descriptive_history":sum(p["research_state"]=="descriptive_only" for p in members),"state":"partial_starters_only" if all(p["source_role"]=="starter" for p in members) else "provider_list_not_verified_complete"}
    return {"league":league,"event_id":s["players"][0]["event_id"],"game_date":date,"teams":teams,"coverage":coverage,"lineup_freshness":freshness(s["source"],now),"injury_freshness":freshness(s["injury_source"],now),"scope":"saved provider lineup evidence only; not confirmed pregame roster, market availability, prediction, or recommendation","players":players}
def report(league,event_id,include_inputs=False,reader=None):
    reader=reader or query
    s=snapshot(league,event_id,reader);date,teams=parse_event(s)
    season=int(date[:4])-(int(date[5:7])<=2) if league=="NFL" else int(date[:4])+(int(date[5:7])>=7)
    if (league=="NFL" and season!=2026) or (league=="NBA" and season!=2027):raise ValueError("snapshot season unsupported")
    if league=="NBA":
        pairs=reader("SELECT coalesce(json_agg(json_build_array(player_id,metrics->>'nba_person_id')),'[]') FROM propline_basketball_nba_players_ids.records")
        mapping=exact_crosswalk(pairs);mapping_source="PropLine exact NBA person IDs"
    else:
        p=CACHE/"nfl-roster-2026.csv";mapping=nfl_crosswalk(p)
        with p.open("rb") as f:mapping_source="nflverse weekly roster ESPN/GSIS exact IDs; sha256="+hashlib.file_digest(f,"sha256").hexdigest()
    mapped={r["player_id"]:mapping[r["player_id"]] for r in s["players"] if r["player_id"] in mapping}
    rows=get_history(league,season,date,mapped,reader)
    result=roster_report(league,s,mapped,rows,datetime.datetime.now(datetime.timezone.utc))
    result.update({"season":season,"identity_mapping_source":mapping_source,"history_as_of_exclusive":date})
    if include_inputs:return {"report":result,"source_snapshot":s,"selected_identity_mapping":mapped,"historical_rows":rows}
    return result
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("league",choices=SPORTS);p.add_argument("event_id");a=p.parse_args()
    print(json.dumps(report(a.league,a.event_id),indent=2,allow_nan=False))
