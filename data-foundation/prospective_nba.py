"""Strict adapter for retained NBA CDN responses. No implicit network access."""
import argparse,json,re
from pathlib import Path
from evidence_ledger import digest,timestamp,now
from prospective_score import load_snapshot
from research_evidence import number
METRICS={"pts":"points","reb":"reboundsTotal","ast":"assists","fg3m":"threePointersMade"}
def team_label(team):
    return " ".join((team["teamCity"],team["teamName"])).casefold()
def observations(snapshot,box,pbp,observed_at):
    g=box["game"];p=pbp["game"];gid=g["gameId"]
    if not re.fullmatch(r"[0-9]{10}",gid) or p["gameId"]!=gid:raise ValueError("game mismatch")
    if g["gameStatus"]!=3:return []
    starts=[a for a in p["actions"] if a.get("period")==1 and a.get("actionType")=="period" and a.get("subType")=="start" and a.get("timeActual")]
    if len(starts)!=1:return []
    start=timestamp(starts[0]["timeActual"]);observed=timestamp(observed_at)
    if not start<observed:raise ValueError("invalid observation time")
    out=[]
    for r in snapshot["records"]:
        league,eid,pid,metric,line=r["key"]
        if league!="NBA" or metric not in METRICS:continue
        identity=r.get("identity",{});hid=identity.get("historical_player_id")
        if not hid or not identity.get("team"):continue
        q=r["quotes"][0]
        if team_label(g["homeTeam"])!=q["home_team"].casefold() or team_label(g["awayTeam"])!=q["away_team"].casefold():continue
        if abs((timestamp(g["gameTimeUTC"])-timestamp(q["commence_time"])).total_seconds())>1800:continue
        teams=[t for t in (g["homeTeam"],g["awayTeam"]) if t["teamTricode"]==identity["team"]]
        if len(teams)!=1:continue
        players=[x for x in teams[0]["players"] if str(x["personId"])==str(hid)]
        if len(players)!=1:continue
        player=players[0]
        value=player.get("statistics",{}).get(METRICS[metric])
        played=player.get("played")=="1"
        out.append({"key":r["key"],"final":True,"participation":"observed" if played else "unverified","value":value if number(value) else None,"actual_start":start.isoformat(),"observed_at":observed.isoformat(),"source_reference":{"provider":"NBA liveData","game_id":gid,"box_digest":digest(box),"pbp_digest":digest(pbp),"scope":"retained supplied response; origin not authenticated"}})
    return out
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("snapshot");p.add_argument("boxscore");p.add_argument("playbyplay");a=p.parse_args()
    print(json.dumps(observations(load_snapshot(a.snapshot),json.loads(Path(a.boxscore).read_text()),json.loads(Path(a.playbyplay).read_text()),now().isoformat()),indent=2))
