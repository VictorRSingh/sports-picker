"""Read-only check of available historical evidence for an archived date; never writes archive files or calls the provider."""
import json,sys,datetime
from pathlib import Path
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root/"data-foundation"))
from capture_sources import history_records
day=datetime.date.fromisoformat(sys.argv[1]).isoformat()
source=json.loads((root/"bettor-lab"/"local-workflow"/day/"source.json").read_text())["payload"]
if source["date"]!=day:raise ValueError("date mismatch")
season=int(day[:4])+(int(day[5:7])>=7)
print(json.dumps(history_records(season,day,source["crosswalk"]),allow_nan=False))
