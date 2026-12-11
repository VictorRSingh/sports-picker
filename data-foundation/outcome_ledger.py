"""Archive observed full-game statistics; never infer sportsbook settlement."""
import argparse,datetime,decimal,json,re
from collections import defaultdict
from coverage_audit import query
from evidence_ledger import read,save,catalog,now,checked_id
from matchup_evidence import stable_id,NBA_METRICS,NFL_METRICS
from research_evidence import number

def event_keys(parent):
    b=parent["payload"]["bundle"];r=b["report"]
    league=r["league"];date=datetime.date.fromisoformat(r["game_date"]).isoformat()
    teams=sorted(r["teams"])
    if league not in ("NBA","NFL") or len(teams)!=2 or len(set(teams))!=2 or not all(stable_id(t) for t in teams):raise ValueError("invalid archive event")
    if league=="NBA":
        raw={p["metrics"].get("source_game_id") for p in b["source_snapshot"]["players"]}
        if len(raw)!=1 or not isinstance(next(iter(raw)),str) or not re.fullmatch(r"[0-9]{1,12}",next(iter(raw))):raise ValueError("NBA event identity unavailable")
        gid=str(int(next(iter(raw))))
    else:gid=None
    return league,date,teams,gid

def load_event(parent):
    league,date,teams,gid=event_keys(parent)
    a,b=teams
    if league=="NFL":
        games=query(f"""SELECT coalesce(json_agg(r),'[]') FROM (SELECT game_id,home,away,home_score,away_score FROM sports_core.games
        WHERE league='NFL' AND game_date='{date}' AND ((home='{a}' AND away='{b}') OR (home='{b}' AND away='{a}'))) r""")
        if len(games)!=1:return None,[],"schedule_missing_or_ambiguous"
        g=games[0];gid=g["game_id"]
        if g["home_score"] is None or g["away_score"] is None:return gid,[],"final_score_unavailable"
        if not stable_id(gid):raise ValueError("invalid source game ID")
        status="nfl_final_score_present"
    else:status="nba_observed_boxscore_not_independently_final_verified"
    rows=query(f"""SELECT coalesce(json_agg(r ORDER BY player_id,team),'[]') FROM
    (SELECT game_id,game_date,player_id,team,opponent,participation,identity_status,workload,metrics
    FROM sports_research.{league.lower()}_games WHERE game_id='{gid}' AND game_date='{date}') r""")
    if not rows:return gid,[],"boxscore_unavailable"
    if {r["team"] for r in rows}!=set(teams) or any({r["team"],r["opponent"]}!=set(teams) for r in rows):raise ValueError("game teams disagree with archive")
    return gid,rows,status

def reconcile(parent,rows):
    r=parent["payload"]["bundle"]["report"];league=r["league"]
    lookup=defaultdict(list)
    for row in rows:lookup[(row["player_id"],row["team"])].append(row)
    results=[]
    for p in r["players"]:
        pid=p["historical_player_id"];matches=lookup[(pid,p["team"])] if pid else []
        state="unmapped_identity" if not pid else "missing_boxscore_row" if not matches else "ambiguous_boxscore_row" if len(matches)!=1 else "observed"
        values={}
        if state=="observed":
            row=matches[0]
            if row["identity_status"] in ("unresolved","name_conflict"):state="identity_uncertain"
            elif row["participation"]!="observed":state="participation_not_verified"
            else:
                keys=NBA_METRICS if league=="NBA" else NFL_METRICS.get(p["position"],())
                if not keys:state="unsupported_position"
                else:values={k:row["metrics"][k] for k in keys if number(row["metrics"].get(k))}
                if keys and not values:state="missing_statistics"
        results.append({"provider_player_id":p["provider_player_id"],"historical_player_id":pid,"team":p["team"],"state":state,"metrics":values})
    return results

def compare(quote,outcome):
    if quote["kind"]!="manual_quote" or outcome["kind"]!="outcome_snapshot":raise ValueError("quote and outcome required")
    q=quote["payload"];o=outcome["payload"]
    if q["archive_id"]!=o["archive_id"]:raise ValueError("archive mismatch")
    if q["market_scope"]!="full_game":return {"state":"scope_unverified","bookmaker_settlement":"unverified"}
    matches=[p for p in o["players"] if p["provider_player_id"]==q["provider_player_id"] and p["team"]==q["team"] and p["historical_player_id"]==q["historical_player_id"]]
    if len(matches)!=1 or matches[0]["state"]!="observed" or q["metric"] not in matches[0]["metrics"]:return {"state":"actual_unavailable","bookmaker_settlement":"unverified"}
    v=decimal.Decimal(str(matches[0]["metrics"][q["metric"]]));line=decimal.Decimal(q["threshold"]);op=q["operator"]
    if op in ("over","under") and v==line:state="equal"
    else:state="threshold_met" if {"at_least":v>=line,"at_most":v<=line,"over":v>line,"under":v<line}[op] else "threshold_not_met"
    return {"state":state,"observed_value":str(v),"threshold":str(line),"bookmaker_settlement":"unverified","validation_eligible":False}

def capture_outcome(archive_id):
    parent=read(archive_id)
    if parent["kind"]!="matchup_snapshot":raise ValueError("matchup archive required")
    started=now();before=catalog()
    gid,rows,status=load_event(parent)
    if before!=catalog():raise ValueError("source catalog changed during outcome capture")
    if not rows:return {"status":status,"saved":False}
    payload={"version":1,"kind":"outcome_snapshot","archive_id":checked_id(archive_id),"source_game_id":gid,"source_status":status,"capture_started_at":started.isoformat(),"capture_finished_at":now().isoformat(),"source_catalog":before,"source_rows":rows,"players":reconcile(parent,rows),"validation_eligible":False,"bookmaker_settlement":"unverified"}
    return save(payload)
if __name__=="__main__":
    p=argparse.ArgumentParser();s=p.add_subparsers(dest="action",required=True)
    c=s.add_parser("capture");c.add_argument("archive_id")
    c=s.add_parser("compare");c.add_argument("quote_id");c.add_argument("outcome_id")
    a=p.parse_args();print(json.dumps(capture_outcome(a.archive_id) if a.action=="capture" else compare(read(a.quote_id),read(a.outcome_id)),indent=2))
