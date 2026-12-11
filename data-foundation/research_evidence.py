"""SP.5B-E: offline descriptive evidence, not forecasts or betting recommendations."""
import argparse,datetime,json,math,re,statistics
from coverage_audit import query
from research_stats import METRICS
def number(x):
    return isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x)
def inputs(league,season,as_of,metric):
    if league not in METRICS or metric not in METRICS[league]:raise ValueError("unsupported metric")
    if type(season) is not int or season not in (range(2021,2027) if league=="NFL" else (2026,2027)):raise ValueError("season not enabled")
    return datetime.date.fromisoformat(as_of).isoformat()
def identity(value):
    if not isinstance(value,str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,32}",value):raise ValueError("invalid source ID")
    return value
def distribution(values):
    n=len(values)
    ordered=sorted(values)
    def percentile(p):
        if not n:return None
        k=(n-1)*p;i=int(k)
        return ordered[i]+(ordered[min(i+1,n-1)]-ordered[i])*(k-i)
    return {"n":n,"mean":statistics.mean(values) if n else None,"median":statistics.median(values) if n else None,"sd":statistics.stdev(values) if n>1 else None,"p10":percentile(.1),"p25":percentile(.25),"p75":percentile(.75),"p90":percentile(.9),"min":ordered[0] if n else None,"max":ordered[-1] if n else None}
def threshold_counts(values,line,operator):
    if not number(line) or operator not in ("at_least","over","under","at_most"):raise ValueError("invalid threshold")
    wins=ties=losses=0
    for v in values:
        if operator in ("over","under") and v==line:ties+=1
        elif {"at_least":v>=line,"over":v>line,"under":v<line,"at_most":v<=line}[operator]:wins+=1
        else:losses+=1
    return {"threshold":line,"operator":operator,"hits":wins,"misses":losses,"equal_excluded":ties,"n":len(values),"hit_fraction_all_observations":wins/len(values) if values else None,"scope":"historical frequencies only; equality is not a verified sportsbook settlement"}
def eligible(rows):
    return [r for r in rows if r["participation"]=="observed" and r.get("identity_status") not in ("unresolved","name_conflict")]
def metric_values(rows,metric):
    return [r["metrics"][metric] for r in rows if number(r["metrics"].get(metric))]
def evidence(rows,metric,line=None,operator="at_least"):
    usable=eligible(rows);values=metric_values(usable,metric)
    recent=metric_values(usable[:5],metric);prior=metric_values(usable[5:15],metric)
    out={"source_rows":len(rows),"excluded_participation":sum(r["participation"]!="observed" for r in rows),"excluded_identity":sum(r["participation"]=="observed" and r.get("identity_status") in ("unresolved","name_conflict") for r in rows),"excluded_metric":len(usable)-len(values),"season":distribution(values),"last_five_appearances":distribution(recent),"preceding_ten_appearances":distribution(prior)}
    if line is not None:out["threshold"]={"season":threshold_counts(values,line,operator),"recent":threshold_counts(recent,line,operator)}
    return out
def workload(rows,league):
    usable=eligible(rows)
    keys=("min","fga","fta","ast") if league=="NBA" else ("attempts","carries","targets","receptions")
    def window_rows(key):
        a=[r["metrics"].get(key) for r in usable]
        recent=distribution([v for v in a[:5] if number(v)]);prior=distribution([v for v in a[5:15] if number(v)])
        return {"recent":recent,"prior":prior,"mean_delta":recent["mean"]-prior["mean"] if recent["n"]>=3 and prior["n"]>=3 else None}
    out={k:window_rows(k) for k in keys}
    a=[r["workload"] for r in usable]
    recent=distribution([v for v in a[:5] if number(v)]);prior=distribution([v for v in a[5:15] if number(v)])
    out["minutes" if league=="NBA" else "offensive_snaps"]={"recent":recent,"prior":prior,"mean_delta":recent["mean"]-prior["mean"] if recent["n"]>=3 and prior["n"]>=3 else None}
    return out
def history(league,player_id,season,date,team=None):
    player_id=identity(player_id)
    extra=f" AND team='{identity(team)}'" if team else ""
    return query(f"""SELECT coalesce(json_agg(r ORDER BY game_date DESC,game_id DESC),'[]') FROM
    (SELECT game_id,game_date,team,opponent,participation,identity_status,workload,metrics FROM sports_research.{league.lower()}_games WHERE player_id='{player_id}' AND season={season} AND game_date<'{date}'{extra}) r""")
def teammate_context(rows,league,teammate_id,season,date,metric):
    teammate=history(league,teammate_id,season,date)
    lookup={(r["game_id"],r["team"]):r for r in teammate}
    groups={"both_observed":[],"teammate_zero_workload":[],"teammate_unknown":[]}
    for r in eligible(rows):
        other=lookup.get((r["game_id"],r["team"]))
        group="teammate_unknown"
        if other and other["identity_status"] not in ("unresolved","name_conflict"):
            if other["participation"]=="observed":group="both_observed"
            elif other["participation"] in ("zero_minutes","zero_offense_snaps"):group="teammate_zero_workload"
        groups[group].append(r)
    return {**{k:evidence(v,metric) for k,v in groups.items()},"scope":"observed same-team game context; missing rows are unknown, zero workload is not injury, no causal inference"}
def opponent_context(league,opponent,season,date,metric,position=None):
    opponent=identity(opponent)
    if league=="NBA" and position is not None:raise ValueError("NBA historical positions not verified")
    if position is not None and position not in ("QB","RB","WR","TE","FB"):raise ValueError("unsupported NFL position")
    if league=="NFL" and position:
        base=f"""SELECT r.game_id,r.game_date,r.participation,r.identity_status,r.metrics FROM sports_research.nfl_games r
        JOIN sports_core.player_stats s ON s.league='NFL' AND s.game_id=r.game_id AND s.player_id=r.player_id AND s.team=r.team AND s.category='offense'
        WHERE r.season={season} AND r.game_date<'{date}' AND r.opponent='{opponent}' AND s.position='{position}'"""
    else:
        base=f"SELECT game_id,game_date,participation,identity_status,metrics FROM sports_research.{league.lower()}_games WHERE season={season} AND game_date<'{date}' AND opponent='{opponent}'"
    rows=query(f"SELECT coalesce(json_agg(r ORDER BY game_date DESC,game_id DESC),'[]') FROM ({base}) r")
    games={}
    for r in rows:games.setdefault(r["game_id"],[]).append(r)
    sums=[];incomplete=0
    for group in games.values():
        valid=eligible(group)
        unknown=any(r["participation"]=="unknown" or (r["participation"]=="observed" and r["identity_status"] in ("unresolved","name_conflict")) for r in group)
        vals=metric_values(valid,metric)
        if unknown or not vals or len(vals)!=len(valid):incomplete+=1;continue
        sums.append(sum(vals))
    return {"opponent":opponent,"position":position,"game_groups":len(games),"excluded_incomplete_groups":incomplete,"observed_player_totals":distribution(sums),"scope":"sum of eligible observed player rows per game, not official team totals; coverage may be incomplete"}
def injury_context(league,player_id,season,date):
    player_id=identity(player_id)
    if league=="NBA":
        return {"status":"unavailable","reason":"No historical as-of injury archive; latest snapshot cannot establish past availability"}
    rows=query(f"""SELECT coalesce(json_agg(r ORDER BY week,phase,team),'[]') FROM (
        SELECT week,phase,team,report_status,practice_status,metrics->>'date_modified' AS source_modified
        FROM nfl_injuries.report WHERE season={season} AND player_id='{player_id}'
        AND metrics->>'date_modified' ~ '^[0-9]{{4}}-[0-9]{{2}}-[0-9]{{2}}T'
        AND left(metrics->>'date_modified',10)<'{date}') r""")
    return {"status":"source_reports_only" if rows else "unknown","reports":rows,"scope":"Latest available source reports with dated modifications before cutoff; not a complete point-in-time archive or proof of absence"}
def report(league,player_id,season,as_of,metric,line=None,operator="at_least",opponent=None,position=None,teammate_id=None,team=None):
    date=inputs(league,season,as_of,metric)
    if teammate_id==player_id:raise ValueError("teammate must differ from player")
    rows=history(league,player_id,season,date,team)
    result={"league":league,"player_id":player_id,"season":season,"as_of_exclusive":date,"metric":metric,"team_filter":team,"performance":evidence(rows,metric,line,operator),"workload":workload(rows,league),"scope":"descriptive only; no calibrated probability or historical point-in-time guarantee"}
    if opponent:
        result["head_to_head"]=evidence([r for r in rows if r["opponent"]==opponent],metric,line,operator)
        result["opponent_context"]=opponent_context(league,opponent,season,date,metric,position)
    if teammate_id:
        result["teammate_context"]=teammate_context(rows,league,teammate_id,season,date,metric)
        result["teammate_injury_context"]=injury_context(league,teammate_id,season,date)
    return result
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("league",choices=METRICS);p.add_argument("player_id");p.add_argument("season",type=int);p.add_argument("as_of");p.add_argument("metric");p.add_argument("--line",type=float);p.add_argument("--operator",choices=("at_least","over","under","at_most"),default="at_least");p.add_argument("--opponent");p.add_argument("--position");p.add_argument("--teammate-id");p.add_argument("--team")
    a=p.parse_args();print(json.dumps(report(**vars(a)),indent=2,allow_nan=False))
