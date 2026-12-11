"""Copy normalized odds to the existing private read-only app projection, never raw API responses."""
import json
from pathlib import Path
from odds_sync import MARKETS
from selection_ledger import verify_quote,ROOT
from app_projection import ROOT as DEST
from propline_sync import save
def publish(dest=DEST):
    if dest.is_symlink() or not dest.is_dir() or dest.stat().st_mode&0o077:raise ValueError("private projection directory required")
    result={"version":1,"feeds":[]}
    for sport in MARKETS:
        data=json.loads((ROOT/(sport+"-latest.json")).read_text())
        if data["version"]!=1 or len(data["rows"])>20000:raise ValueError("invalid quote feed")
        for row in data["rows"]:
            verify_quote(row)
            if row["sport"]!=sport:raise ValueError("wrong sport")
        result["feeds"].append({"sport":sport,**data})
    save(dest/"odds.json",result)
    print("price projection",sum(len(x["rows"]) for x in result["feeds"]),"quotes")
if __name__=="__main__":publish()
