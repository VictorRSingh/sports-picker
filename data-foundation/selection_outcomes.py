"""Read-only resolution of a saved research selection against existing game logs."""
import argparse,json
from decimal import Decimal
from evidence_ledger import read
from outcome_ledger import load_event
from research_evidence import number
def resolve(selection,loader=read,event_loader=load_event):
    if selection["kind"]!="research_selection":raise ValueError("selection required")
    p=selection["payload"];q=p["quote"]
    result={"selection_id":selection["record_id"],"state":"archive_required","bookmaker_settlement":"unverified","validation_eligible":False}
    if not p.get("archive_id"):return result
    parent=loader(p["archive_id"])
    if parent["kind"]!="matchup_snapshot":raise ValueError("invalid archive")
    report=parent["payload"]["bundle"]["report"]
    if report["event_id"]!=q["event_id"] or {"NBA":"basketball_nba","NFL":"football_nfl"}.get(report["league"])!=q["sport"]:raise ValueError("event mismatch")
    matched=[r for r in report["players"] if r["provider_player_id"]==q["player_id"]]
    if len(matched)!=1 or not matched[0]["historical_player_id"]:return {**result,"state":"identity_unresolved"}
    player=matched[0];gid,rows,status=event_loader(parent)
    reference={"league":report["league"],"game_id":gid,"player_id":player["historical_player_id"],"team":player["team"],"metric":q["metric"],"source_status":status}
    if not rows:return {**result,"state":status,"reference":reference}
    matches=[r for r in rows if r["player_id"]==player["historical_player_id"] and r["team"]==player["team"]]
    if len(matches)!=1:return {**result,"state":"game_log_missing_or_ambiguous","reference":reference}
    r=matches[0];v=r["metrics"].get(q["metric"])
    if r["participation"]!="observed" or r["identity_status"] in ("unresolved","name_conflict") or not number(v):return {**result,"state":"observation_unverified","reference":reference}
    actual=Decimal(str(v));line=Decimal(q["line"])
    if q["side"] not in ("over","under"):raise ValueError("invalid side")
    state="equal" if actual==line else "threshold_met" if (actual>line if q["side"]=="over" else actual<line) else "threshold_not_met"
    return {**result,"state":state,"observed_value":str(actual),"reference":reference}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("selection_id");a=p.parse_args()
    print(json.dumps(resolve(read(a.selection_id)),indent=2))
