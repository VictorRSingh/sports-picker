"""Audit blockers for prospective evaluation. No model estimates or market rankings."""
import datetime,json
from evidence_ledger import now,timestamp,query
from selection_review import review
from app_projection import ROOT
from selection_ledger import verify_quote

def audit_quotes(data,clock):
    counts={"quotes":0,"exact_player_ids":0,"provider_pregame":0,"market_timestamp_present":0,"recent_fetch":0}
    for feed in data["feeds"]:
        for q in feed["rows"]:
            verify_quote(q);counts["quotes"]+=1
            if q["player_id"]:counts["exact_player_ids"]+=1
            fetched=timestamp(q["fetched_at"]);start=timestamp(q["commence_time"])
            if q["live"] is False and fetched<start and clock<start:counts["provider_pregame"]+=1
            if q["source_updated_at"] is not None:counts["market_timestamp_present"]+=1
            if datetime.timedelta(0)<=clock-fetched<=datetime.timedelta(minutes=60):counts["recent_fetch"]+=1
    return counts

def readiness():
    records=review()["records"]
    return {"checked_at":now().isoformat(),"quote_diagnostics":audit_quotes(json.loads((ROOT/"odds.json").read_text()),now()),"reviewed_records":len(records),"eligible_records":sum(r["validation_eligible"] is True for r in records),"prospective_evaluation_ready":False,"blockers":["Independent event start and final game verification not established","Point-in-time source history and frozen evaluation cohort not established","No independently eligible prospective observations; prediction and confidence display disabled"],"scope":"data readiness only; recent fetch does not establish live market availability"}
if __name__=="__main__":print(json.dumps(readiness(),indent=2))
