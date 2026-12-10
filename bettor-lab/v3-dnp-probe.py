"""Inspect one existing historical game against the NBA CDN.
Read-only DB, one HTTP request, no retries; no production data changes.
"""
import importlib.util, json, pathlib, re, urllib.request
from app_projection import reader
from collections import Counter

p=pathlib.Path(__file__).with_name("v3-dnp-boxscore.py")
spec=importlib.util.spec_from_file_location("box",p)
box=importlib.util.module_from_spec(spec);spec.loader.exec_module(box)

def main():
    # Only the existing authorized research view is used.
    sql="""SELECT row_to_json(r) FROM (
        SELECT game_id,game_date,array_agg(DISTINCT team ORDER BY team) AS teams
        FROM sports_research.nba_games
        WHERE season=2027 AND game_id ~ '^[0-9]{1,10}$'
        AND game_date < DATE '2026-12-10'
        GROUP BY game_id,game_date HAVING count(DISTINCT team)=2
        ORDER BY game_date DESC,game_id LIMIT 1
    ) r"""
    row=reader(sql)
    if not row or not re.fullmatch(r"\d{1,10}",row["game_id"]):
        raise ValueError("no verified numeric game identity")
    gid=row["game_id"].zfill(10)
    url="https://cdn.nba.com/static/json/liveData/boxscore/boxscore_"+gid+".json"
    req=urllib.request.Request(url,headers={"User-Agent":"SportsPicker-Research/1.0","Accept":"application/json"})
    with urllib.request.urlopen(req,timeout=15) as response:
        if response.geturl()!=url:raise ValueError("unexpected redirect")
        raw=response.read(2*1024**2+1)
    if len(raw)>2*1024**2:raise ValueError("response too large")
    payload=json.loads(raw)
    game=payload.get("game",{})
    if str(game.get("gameEt",""))[:10]!=row["game_date"]:raise ValueError("game date mismatch")
    home=game.get("homeTeam",{}).get("teamTricode")
    away=game.get("awayTeam",{}).get("teamTricode")
    if not home or not away or sorted([home,away])!=row["teams"]:raise ValueError("game team mismatch")
    rows=box.parse_boxscore(payload,gid,home,away)
    print(json.dumps({"gameId":gid,"gameDate":row["game_date"],"home":home,"away":away,"playerRows":len(rows),"participation":dict(Counter(r["state"] for r in rows)),"explicitReasonCounts":dict(Counter(r["reason"] for r in rows if r["reason"])),"scope":"one game source contract probe, not coverage verification"},indent=2))
if __name__=="__main__":main()
