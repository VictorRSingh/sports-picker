"""Read-only NBA history evidence export for the private offline experiment.
Run from the existing OptiPlex data-foundation directory via stdin.
No writes, provider calls, or production changes.
"""
import datetime as dt, hashlib, json, sys
from pathlib import Path
from zoneinfo import ZoneInfo
from app_projection import reader
from matchup_evidence import get_history
from research_evidence import eligible, number

ROOT = Path.home()/".local/share/sports-picker-data/public-projection"
now = dt.datetime.now(dt.timezone.utc)
day = now.astimezone(ZoneInfo("America/Toronto")).date().isoformat()
raw = (ROOT/"research.json").read_bytes()
projection = json.loads(raw)
events = []
for e in projection["events"]:
    if e["league"] != "NBA" or e["game_date"] != day:
        continue
    if e["history_as_of_exclusive"] != day:
        raise ValueError("history cutoff mismatch")
    mapped = {p["provider_player_id"]:p["historical_player_id"] for p in e["players"] if p["historical_player_id"]}
    rows = get_history("NBA", e["season"], day, mapped, reader=reader)
    groups = {}
    for r in eligible(rows):
        if r["game_date"] >= day:
            raise ValueError("history cutoff violated")
        key = (r["player_id"],r["team"])
        groups.setdefault(key,[]).append(r)
    players = []
    for p in e["players"]:
        pid = p["historical_player_id"]
        if not pid:
            continue
        records = sorted(groups.get((pid,p["team"]),[]),key=lambda r:(r["game_date"],r["game_id"]))
        if len({r["game_id"] for r in records}) != len(records):
            raise ValueError("duplicate game identity")
        players.append({"player_id":p["provider_player_id"],"historical_player_id":pid,"team":p["team"],"rows":[{"game_id":r["game_id"],"date":r["game_date"],"opponent":r["opponent"],"minutes":r["workload"] if number(r["workload"]) else None,"metrics":{k:v for k,v in r["metrics"].items() if k in ("pts","reb","ast","fg3m","stl","blk") and number(v)}} for r in records]})
    events.append({"event_id":e["event_id"],"date":day,"teams":e["teams"],"players":players})
print(json.dumps({"version":1,"generated_at":now.isoformat(),"history_as_of_exclusive":day,"research_sha256":hashlib.sha256(raw).hexdigest(),"scope":"saved same-team observed game rows; not a historical as-of archive or availability confirmation","events":events},allow_nan=False,separators=(",",":")))
