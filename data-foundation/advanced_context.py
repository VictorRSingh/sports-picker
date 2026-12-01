"""Descriptive matchup context using exact source identifiers, never assumed availability."""
import collections,datetime
from matchup_evidence import SPORTS,stable_id
from research_evidence import eligible,number,distribution,workload

def injury_source(league,reader):
    schema="propline_"+SPORTS[league]+"_injuries"
    return reader(f"""SELECT json_build_object('source',(SELECT row_to_json(s) FROM {schema}.source s),'rows',coalesce((SELECT json_agg(r) FROM (SELECT player_id,team,name,status,metrics->>'team' AS team_name,metrics->>'official_status' AS official_status,metrics->>'official_game_at' AS official_game_at,metrics->>'source_updated_at' AS updated_at FROM {schema}.records) r),'[]'))""")

# Explicit source code aliases for teams absent from the saved injury feed.
# Use only if the historical source actually contains the code.
ALIASES={"New York Knicks":"NYK","Los Angeles Clippers":"LAC","Golden State Warriors":"GSW","Utah Jazz":"UTA","Los Angeles Rams":"LA"}
def team_codes(injuries,known):
    pairs=collections.defaultdict(set)
    for r in injuries:
        if r.get("team_name") and r.get("team") in known:pairs[r["team_name"]].add(r["team"])
    for name,code in ALIASES.items():
        if code in known and name not in pairs:pairs[name].add(code)
    return {k:next(iter(v)) for k,v in pairs.items() if len(v)==1}

def team_rows(league,season,date,teams,reader):
    if league not in SPORTS or type(season) is not int or not all(stable_id(t) for t in teams):raise ValueError("invalid team query")
    date=datetime.date.fromisoformat(date).isoformat()
    if not teams:return []
    codes=",".join("'"+t+"'" for t in sorted(teams))
    return reader(f"""SELECT coalesce(json_agg(r),'[]') FROM (SELECT game_id,game_date,player_id,team,opponent,participation,identity_status,workload,metrics FROM sports_research.{league.lower()}_games WHERE season={season} AND game_date<'{date}' AND (team IN ({codes}) OR opponent IN ({codes}))) r""")

def opponent_totals(rows,team,metric):
    games=collections.defaultdict(list)
    for r in rows:
        if r["opponent"]==team:games[r["game_id"]].append(r)
    values=[];excluded=0
    for g in games.values():
        e=eligible(g)
        if any(r["participation"]=="unknown" or r.get("identity_status") in ("unresolved","name_conflict") for r in g) or not e or any(not number(r["metrics"].get(metric)) for r in e):
            excluded+=1;continue
        values.append(sum(r["metrics"][metric] for r in e))
    return {"distribution":distribution(values),"game_groups":len(games),"excluded_groups":excluded,"scope":"Observed player-row totals per game, not official defensive totals; missing rows may remain."}

def teammate_split(rows,other,metrics):
    lookup=collections.defaultdict(list)
    for r in other:lookup[(r["game_id"],r["team"])].append(r)
    groups={k:[] for k in ("both_observed","zero_workload","unknown")}
    for r in eligible(rows):
        matches=lookup[(r["game_id"],r["team"])]
        state="unknown"
        if len(matches)==1 and matches[0].get("identity_status") not in ("unresolved","name_conflict"):
            p=matches[0]["participation"]
            if p=="observed":state="both_observed"
            elif p in ("zero_minutes","zero_offense_snaps"):state="zero_workload"
        groups[state].append(r)
    return {k:{"appearances":len(v),"metrics":{m:distribution([r["metrics"][m] for r in v if number(r["metrics"].get(m))]) for m in metrics}} for k,v in groups.items()}

def add_context(event,rows,team_history,injury,mapping,codes,team_names):
    league=event["league"];teams={codes[n]:n for n in team_names if n in codes}
    reports=[r for r in injury["rows"] if r["team"] in teams]
    by_id=collections.defaultdict(list)
    for r in team_history:by_id[r["player_id"]].append(r)
    player_rows=collections.defaultdict(list)
    for r in rows:player_rows[r["player_id"]].append(r)
    event["advanced"]={"teams":teams,"unmapped_team_names":[n for n in team_names if n not in codes],"injury_fetched_at":(injury.get("source") or {}).get("fetched_at"),"injury_reports":reports,"scope":"Saved source reports; current roster, injury effect and completeness unverified."}
    all_metrics=sorted({m for p in event["players"] for m in p["performance"]})
    # Observed player totals only; NFL mixed-position rows do not establish positional defense.
    event["advanced"]["opponent_totals"]={t:{m:opponent_totals(team_history,t,m) for m in all_metrics} for t in teams}
    for p in event["players"]:
        history=player_rows[p["historical_player_id"]]
        history=sorted(history,key=lambda r:(r["game_date"],r["game_id"]),reverse=True)
        metrics=list(p["performance"])
        own=[r for r in reports if r["player_id"]==p["provider_player_id"]]
        previous_teams={r["team"] for r in eligible(history)}
        related=[r for r in reports if r["team"] in previous_teams and r["player_id"]!=p["provider_player_id"] and r["player_id"] in mapping]
        splits=[]
        for r in sorted(related,key=lambda x:(x.get("name") or "",x["player_id"]))[:8]:
            teammate_rows=by_id[mapping[r["player_id"]]]
            shared=[h for h in history if h["team"]==r["team"]]
            split=teammate_split(shared,teammate_rows,metrics)
            if not any(split[k]["appearances"] for k in ("both_observed","zero_workload")):continue
            splits.append({"name":r["name"],"team":r["team"],"source_status":r["status"],"groups":split})
        p["advanced"]={"workload":workload(history,league),"head_to_head":{t:{m:distribution([r["metrics"][m] for r in eligible(history) if r.get("opponent")==t and number(r["metrics"].get(m))]) for m in metrics} for t in teams},"own_reports":own,"teammate_observations":splits,"teammate_scope":"Historical same-team observations for up to eight alphabetically selected injury-listed players; zero workload is not proof of injury; no causal inference."}
