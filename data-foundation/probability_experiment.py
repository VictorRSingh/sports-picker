"""Private experimental threshold model. Not a validated forecast or betting recommendation.

Estimate conditional historical outcome distributions using an explicitly fixed blend.
Never publish estimates into the app projection; prospective verification is required.
"""
import collections,datetime,hashlib,json,math,statistics
from pathlib import Path
from app_projection import ROOT,reader
from evidence_ledger import now,timestamp,catalog
from matchup_evidence import get_history
from research_evidence import eligible,number
from selection_ledger import verify_quote
from research_backtest import scores
from research_refresh import validate
from propline_sync import save

MODEL="conditional-threshold-blend-v1"
MIN_N=10
TASKS={"NBA":{"pts":None,"reb":None,"ast":None,"fg3m":None},
       "NFL":{"passing_yards":"attempts","rushing_yards":"carries","receiving_yards":"targets","receptions":"targets"}}
OUT=ROOT.parent/"probability-experiment.json"

def counts(values,line):
    return {"over":sum(v>line for v in values),"equal":sum(v==line for v in values),"under":sum(v<line for v in values)}

def distribution(values,line):
    if not number(line) or line*2%1 or any(not number(v) or v%1 for v in values):raise ValueError("integer-valued observations and integer/half line required")
    if len(values)<MIN_N:return None
    full=counts(values,line);recent=counts(values[-10:],line)
    support=("over","equal","under") if line%1==0 else ("over","under")
    def smoothed(c,n):return {k:(c[k]+1)/(n+len(support)) if k in support else 0.0 for k in ("over","equal","under")}
    baseline=smoothed(full,len(values));short=smoothed(recent,min(len(values),10))
    return {"n":len(values),"recent_n":min(len(values),10),"counts":full,"recent_counts":recent,"baseline":baseline,
            "experimental":{k:(baseline[k]+short[k])/2 for k in baseline},
            "scope":"conditional on observed participation; equality not bookmaker settlement"}

def valid_values(rows,metric):
    return [r["metrics"][metric] for r in eligible(rows) if number(r["metrics"].get(metric)) and r["metrics"][metric]%1==0]

def enough_opportunity(rows,opp):
    return not opp or sum(number(r["metrics"].get(opp)) and r["metrics"][opp]>=1 for r in eligible(rows)[-5:])>=3

def load(league):
    keys=sorted(set(TASKS[league])|{v for v in TASKS[league].values() if v})
    obj="jsonb_build_object("+",".join("'"+k+"',metrics->'"+k+"'" for k in keys)+")"
    return reader(f"""SELECT coalesce(json_agg(r ORDER BY game_date,game_id,player_id,team),'[]') FROM
    (SELECT season,game_date,game_id,player_id,team,participation,identity_status,{obj} AS metrics
     FROM sports_research.{league.lower()}_games WHERE game_date<'2026-11-30') r""")

def retrospective(rows,metric,opp,cutoff):
    # Threshold constructed solely from prior games, never from the observed target.
    # Not archived sportsbook lines. Same date observations added only after scoring.
    history=collections.defaultdict(list);days=collections.defaultdict(list)
    for r in rows:days[r["game_date"]].append(r)
    base=[];blend=[];games=set();excluded=collections.Counter()
    for date,day in sorted(days.items()):
        seen=collections.Counter((r["season"],r["player_id"],r["team"]) for r in day)
        pending=[]
        for r in day:
            key=(r["season"],r["player_id"],r["team"])
            if seen[key]!=1 or not eligible([r]):continue
            v=r["metrics"].get(metric)
            if not number(v) or v%1:continue
            past=history[key]
            if date>=cutoff:
                values=valid_values(past,metric)
                if len(values)<MIN_N:excluded["insufficient_history"]+=1
                elif not enough_opportunity(past,opp):excluded["insufficient_opportunity"]+=1
                else:
                    line=math.floor(statistics.median(values))+.5
                    d=distribution(values,line);y=int(v>line)
                    base.append((d["baseline"]["over"],y));blend.append((d["experimental"]["over"],y));games.add(r["game_id"])
            pending.append((key,r))
        for key,r in pending:history[key].append(r)
    return {"baseline":scores(base),"experimental":scores(blend),"games":len(games),"excluded":dict(excluded),"threshold":"floor of prior median + 0.5; synthetic, not sportsbook market"}

def current(root=ROOT,clock=None,history_reader=get_history):
    clock=clock or now()
    hashes=validate(root)
    context=json.loads((root/"price-context.json").read_text())
    odds=json.loads((root/"odds.json").read_text())
    feeds={f["sport"]:f["rows"] for f in odds["feeds"]}
    result=[];skipped=collections.Counter()
    for e in context["events"]:
        league=e["league"];date=datetime.date.fromisoformat(e["game_date"]).isoformat()
        season=int(date[:4])+(int(date[5:7])>=7) if league=="NBA" else int(date[:4])-(int(date[5:7])<=2)
        mapping={p["provider_player_id"]:p["historical_player_id"] for p in e["players"] if p["historical_player_id"]}
        histories=collections.defaultdict(list)
        for r in history_reader(league,season,date,mapping,reader):
            if r["game_date"]>=date:raise ValueError("history cutoff violated")
            histories[r["player_id"]].append(r)
        sport={"NBA":"basketball_nba","NFL":"football_nfl"}[league]
        players={p["provider_player_id"]:p for p in e["players"]}
        grouped=collections.defaultdict(list)
        for q in feeds[sport]:
            if q["event_id"]!=e["event_id"]:continue
            verify_quote(q)
            grouped[(q["player_id"],q["metric"],q["line"])].append(q)
        for (pid,metric,line),qs in sorted(grouped.items(),key=lambda x:str(x[0])):
            q=qs[0]
            if metric not in TASKS[league]:skipped["unsupported_metric"]+=1;continue
            if q["live"] is not False or not timestamp(q["fetched_at"])<=clock<timestamp(q["commence_time"]):skipped["not_provider_pregame"]+=1;continue
            p=players.get(pid,{})
            team=p.get("last_observed_team")
            if not team or team not in e.get("advanced",{}).get("teams",{}):skipped["team_unresolved"]+=1;continue
            rows=sorted((r for r in histories[p["historical_player_id"]] if r["team"]==team),key=lambda r:(r["game_date"],r["game_id"]))
            if len({r["game_id"] for r in rows})!=len(rows):skipped["duplicate_game"]+=1;continue
            if not enough_opportunity(rows,TASKS[league][metric]):skipped["insufficient_opportunity"]+=1;continue
            d=distribution(valid_values(rows,metric),float(line))
            if d is None:skipped["insufficient_history"]+=1;continue
            result.append({"league":league,"event_id":e["event_id"],"player_id":pid,"name":q["provider_name"],"last_observed_team":team,"metric":metric,"line":line,"quote_ids":sorted(x["quote_id"] for x in qs),"roster_state":p["roster_state"],"estimate":d,"prediction_display_allowed":False})
    if validate(root)!=hashes:raise ValueError("projection changed during experiment")
    return {"projection_sha256":hashes,"estimates":result,"excluded":dict(skipped)}

def main():
    before=catalog()
    result=current();evaluations={}
    for league,tasks in TASKS.items():
        rows=load(league)
        cutoff="2026-10-01" if league=="NBA" else "2025-09-01"
        evaluations[league]={m:retrospective(rows,m,o,cutoff) for m,o in tasks.items()}
        for m,r in evaluations[league].items():
            print(league,m,"n",r["experimental"]["n"],"baseline Brier",round(r["baseline"]["brier"],4),"blend Brier",round(r["experimental"]["brier"],4),flush=True)
    if before!=catalog():raise ValueError("source catalog changed")
    out={"version":1,"model":MODEL,"generated_at":now().isoformat(),"validation_eligible":False,"prediction_display_allowed":False,"retrospective":evaluations,**result}
    save(OUT,out)
    print("Private experimental threshold estimates",len(result["estimates"]),"excluded",result["excluded"],flush=True)
    for r in result["estimates"]:
        if r["event_id"]=="852598" and r["name"]=="Alperen Sengun" and r["metric"]=="pts":
            print("Example",r["name"],r["line"],r["estimate"],flush=True)
if __name__=="__main__":main()
