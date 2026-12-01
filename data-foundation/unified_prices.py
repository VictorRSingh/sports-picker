"""Private historical context for priced events, even without published lineups."""
import datetime,json,collections,hashlib
from pathlib import Path
from zoneinfo import ZoneInfo
from app_projection import ROOT,reader
from matchup_evidence import exact_crosswalk,nfl_crosswalk,get_history,CACHE,stable_id
from research_evidence import evidence,eligible,number
from propline_sync import save
from selection_ledger import verify_quote
from odds_sync import MARKETS
def join_context(feed,rosters,mapping,history_reader=get_history,advanced_reader=None):
    sport=feed["sport"]
    league={"basketball_nba":"NBA","football_nfl":"NFL"}[sport]
    groups=collections.defaultdict(list)
    for row in feed["rows"]:
        verify_quote(row)
        if row["sport"]!=sport:raise ValueError("sport mismatch")
        groups[row["event_id"]].append(row)
    results=[]
    if advanced_reader:
        from advanced_context import injury_source,team_codes,team_rows,add_context
        injury=injury_source(league,advanced_reader)
        known=set(advanced_reader(f"SELECT json_agg(DISTINCT team) FROM sports_research.{league.lower()}_games"))
        codes=team_codes(injury["rows"],known)
    for event_id,quotes in groups.items():
        starts={r["commence_time"] for r in quotes}
        teams={(r["home_team"],r["away_team"]) for r in quotes}
        if len(starts)!=1 or len(teams)!=1:raise ValueError("event metadata conflict")
        date=datetime.datetime.fromisoformat(next(iter(starts))).astimezone(ZoneInfo("America/Toronto")).date().isoformat()
        roster=next((e for e in rosters if e["league"]==league and e["event_id"]==event_id and e["game_date"]==date),None)
        roster_players={p["provider_player_id"]:p for p in roster["players"]} if roster else {}
        mapped={r["player_id"]:mapping[r["player_id"]] for r in quotes if r["player_id"] in mapping}
        season=int(date[:4])+(int(date[5:7])>=7) if league=="NBA" else int(date[:4])-(int(date[5:7])<=2)
        history=history_reader(league,season,date,mapped,reader) if mapped else []
        histories=collections.defaultdict(list)
        for h in history:
            if h["game_date"]>=date:raise ValueError("history cutoff violated")
            histories[h["player_id"]].append(h)
        for rows in histories.values():rows.sort(key=lambda r:(r["game_date"],r["game_id"]),reverse=True)
        players=[]
        for pid in sorted({r["player_id"] for r in quotes if r["player_id"]}):
            rows=histories[mapped[pid]] if pid in mapped else []
            confirmed=roster_players.get(pid)
            names=sorted({r["provider_name"] for r in quotes if r["player_id"]==pid})
            metrics=sorted({r["metric"] for r in quotes if r["player_id"]==pid})
            stats={m:evidence(rows,m) for m in metrics}
            recent=[{"date":r["game_date"],"team":r["team"],"metrics":{m:r["metrics"].get(m) if number(r["metrics"].get(m)) else None for m in metrics}} for r in reversed(eligible(rows)[:15])]
            players.append({"provider_player_id":pid,"provider_names":names,"historical_player_id":mapped.get(pid),"history_as_of_exclusive":date,"last_observed_team":rows[0]["team"] if rows else None,"last_observed_date":rows[0]["game_date"] if rows else None,"roster_state":"listed_by_provider" if confirmed else "not_verified","performance":stats,"recent_observations":recent})
        event={"league":league,"event_id":event_id,"game_date":date,"roster_state":"matching_saved_roster" if roster else "roster_unavailable","players":players}
        if advanced_reader:
            names=next(iter(teams))
            th=team_rows(league,season,date,{codes[n] for n in names if n in codes},advanced_reader)
            add_context(event,history,th,injury,mapping,codes,names)
        results.append(event)
    return results
def publish(root=ROOT):
    odds_raw=(root/"odds.json").read_bytes();research_raw=(root/"research.json").read_bytes()
    odds=json.loads(odds_raw);research=json.loads(research_raw)
    nba=exact_crosswalk(reader("SELECT coalesce(json_agg(json_build_array(player_id,metrics->>'nba_person_id')),'[]') FROM propline_basketball_nba_players_ids.records"))
    nfl=nfl_crosswalk(CACHE/"nfl-roster-2026.csv")
    events=[]
    for f in odds["feeds"]:events.extend(join_context(f,research["events"],nba if f["sport"]=="basketball_nba" else nfl,advanced_reader=reader))
    if (root/"odds.json").read_bytes()!=odds_raw or (root/"research.json").read_bytes()!=research_raw:raise ValueError("input projection changed during context build")
    save(root/"price-context.json",{"version":1,"odds_sha256":hashlib.sha256(odds_raw).hexdigest(),"research_sha256":hashlib.sha256(research_raw).hexdigest(),"generated_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"scope":"all-team season history for priced players; no assumed current team, confirmed availability or market advice","events":events})
    print("context",len(events),"events",sum(len(e["players"]) for e in events),"priced player entries",sum(any(m["season"]["n"]>0 for m in p["performance"].values()) for e in events for p in e["players"]),"with historical observations")
if __name__=="__main__":publish()
