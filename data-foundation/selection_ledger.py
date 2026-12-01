"""Record a researched quote, independently of any wager; reference actual game logs later."""
import argparse,datetime,hashlib,json,re
from decimal import Decimal
from zoneinfo import ZoneInfo
from pathlib import Path
from evidence_ledger import checked_id,save,read,now,timestamp
from odds_sync import canonical,MARKETS,BOOKS
ROOT=Path.home()/".local/share/sports-picker-data/odds"
def verify_quote(row):
    rid=checked_id(row["quote_id"])
    if hashlib.sha256(canonical({k:v for k,v in row.items() if k!="quote_id"})).hexdigest()!=rid:raise ValueError("quote digest mismatch")
    sport=row.get("sport")
    if sport not in MARKETS or MARKETS[sport].get(row.get("market"))!=row.get("metric") or row.get("bookmaker") not in BOOKS:raise ValueError("unsupported quote market")
    if not isinstance(row.get("event_id"),str) or not re.fullmatch(r"[0-9]{1,24}",row["event_id"]):raise ValueError("invalid event ID")
    prefix="nba" if sport=="basketball_nba" else "espn"
    pid=row.get("player_id")
    if pid is not None and (not isinstance(pid,str) or not re.fullmatch(prefix+r":[0-9]{1,24}",pid)):raise ValueError("invalid player ID")
    for field in ("home_team","away_team","provider_name"):
        v=row.get(field)
        if not isinstance(v,str) or not v.strip() or len(v)>120 or any(ord(c)<32 for c in v):raise ValueError("invalid quote label")
    if row["home_team"]==row["away_team"] or row.get("side") not in ("over","under"):raise ValueError("invalid quote side or teams")
    if type(row.get("american_price")) is not int or abs(row["american_price"])<100:raise ValueError("invalid American price")
    line=row.get("line")
    if not isinstance(line,str) or not re.fullmatch(r"-?[0-9]{1,6}(?:\.[0-9]{1,4})?",line):raise ValueError("invalid line")
    n=Decimal(line)
    if n*2%1 or (n<0 and row["metric"] not in ("passing_yards","rushing_yards","receiving_yards")):raise ValueError("invalid threshold")
    if row.get("live") is not None and type(row["live"]) is not bool:raise ValueError("invalid live flag")
    timestamp(row["commence_time"]);fetched=timestamp(row["fetched_at"])
    if row.get("source_updated_at") is not None and timestamp(row["source_updated_at"])>fetched:raise ValueError("future market timestamp")
    if row.get("settlement")!="unverified":raise ValueError("unverified settlement required")
    return row
def quote_lookup(sport,quote_id,root=ROOT):
    checked_id(quote_id)
    if sport not in MARKETS:raise ValueError("unsupported sport")
    data=json.loads((root/(sport+"-latest.json")).read_text())
    hits=[r for r in data["rows"] if r["quote_id"]==quote_id]
    if len(hits)!=1:raise ValueError("quote unavailable or ambiguous")
    return verify_quote(hits[0])
def selection(row,archive=None,clock=None):
    row=verify_quote(row);clock=clock or now()
    fetched=timestamp(row["fetched_at"]);start=timestamp(row["commence_time"])
    if fetched>clock:raise ValueError("future quote fetch")
    timing="pregame_by_provider_clock" if row["live"] is False and fetched<start and clock<start else "live_or_after_start" if row["live"] is True or clock>=start else "unknown"
    if not row["player_id"]:raise ValueError("exact player identity required")
    archive_id=None
    if archive:
        if archive["kind"]!="matchup_snapshot":raise ValueError("matchup archive required")
        r=archive["payload"]["bundle"]["report"]
        league={"basketball_nba":"NBA","football_nfl":"NFL"}[row["sport"]]
        if r["league"]!=league or r["event_id"]!=row["event_id"] or not row["player_id"] or not any(p["provider_player_id"]==row["player_id"] for p in r["players"]):raise ValueError("quote and archive mismatch")
        if r.get("game_date")!=start.astimezone(ZoneInfo("America/Toronto")).date().isoformat():raise ValueError("quote and archive date mismatch")
        archive_id=checked_id(archive["record_id"])
    return {"version":1,"kind":"research_selection","quote":row,"archive_id":archive_id,"recorded_at_client":clock.isoformat(),"timing":timing,"wager_status":"not_recorded","validation_eligible":False,"outcome_reference":{"provider_event_id":row["event_id"],"provider_player_id":row["player_id"],"metric":row["metric"],"status":"unresolved_game_log_reference"},"scope":"research observation only; no wager or forecast"}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("sport",choices=MARKETS);p.add_argument("quote_id");p.add_argument("--archive-id");a=p.parse_args()
    print(json.dumps(save(selection(quote_lookup(a.sport,a.quote_id),read(a.archive_id) if a.archive_id else None)),indent=2))
