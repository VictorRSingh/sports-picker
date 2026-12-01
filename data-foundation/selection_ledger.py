"""Record a researched quote, independently of any wager; reference actual game logs later."""
import argparse,datetime,hashlib,json
from pathlib import Path
from evidence_ledger import checked_id,save,read,now,timestamp
from odds_sync import canonical,MARKETS
ROOT=Path.home()/".local/share/sports-picker-data/odds"
def verify_quote(row):
    rid=checked_id(row["quote_id"])
    if hashlib.sha256(canonical({k:v for k,v in row.items() if k!="quote_id"})).hexdigest()!=rid:raise ValueError("quote digest mismatch")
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
    archive_id=None
    if archive:
        if archive["kind"]!="matchup_snapshot":raise ValueError("matchup archive required")
        r=archive["payload"]["bundle"]["report"]
        league={"basketball_nba":"NBA","football_nfl":"NFL"}[row["sport"]]
        if r["league"]!=league or r["event_id"]!=row["event_id"] or not row["player_id"] or not any(p["provider_player_id"]==row["player_id"] for p in r["players"]):raise ValueError("quote and archive mismatch")
        archive_id=checked_id(archive["record_id"])
    return {"version":1,"kind":"research_selection","quote":row,"archive_id":archive_id,"recorded_at_client":clock.isoformat(),"timing":timing,"wager_status":"not_recorded","validation_eligible":False,"outcome_reference":{"provider_event_id":row["event_id"],"provider_player_id":row["player_id"],"metric":row["metric"],"status":"unresolved_game_log_reference"},"scope":"research observation only; no wager or forecast"}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("sport",choices=MARKETS);p.add_argument("quote_id");p.add_argument("--archive-id");a=p.parse_args()
    print(json.dumps(save(selection(quote_lookup(a.sport,a.quote_id),read(a.archive_id) if a.archive_id else None)),indent=2))
