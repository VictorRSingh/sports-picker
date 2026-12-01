"""Private single-pass free sportsbook odds capture; no polling or betting actions."""
import datetime,fcntl,hashlib,json,re,urllib.parse
from decimal import Decimal
from pathlib import Path
import propline_sync as pl
from evidence_ledger import timestamp
BOOKS=("draftkings","fanduel","betmgm","betrivers","bovada")
MARKETS={
 "basketball_nba":{"player_points":"pts","player_rebounds":"reb","player_assists":"ast","player_threes":"fg3m","player_steals":"stl","player_blocks":"blk"},
 "football_nfl":{"player_pass_yds":"passing_yards","player_pass_tds":"passing_tds","player_pass_attempts":"attempts","player_rush_yds":"rushing_yards","player_rush_attempts":"carries","player_reception_yds":"receiving_yards","player_receptions":"receptions","player_reception_tds":"receiving_tds"}}
def canonical(obj):
    return json.dumps(obj,sort_keys=True,separators=(",",":"),allow_nan=False).encode()
def normalize(sport,raw,fetched_at):
    if sport not in MARKETS or not isinstance(raw,list):raise ValueError("unexpected odds response")
    rows=[];seen=set();skipped=0
    for e in raw:
        if e.get("sport_key")!=sport or not re.fullmatch(r"[0-9]{1,24}",str(e.get("id",""))):raise ValueError("invalid event identity")
        start=timestamp(e["commence_time"])
        for b in e["bookmakers"]:
            if b.get("key") not in BOOKS:continue
            for m in b["markets"]:
                metric=MARKETS[sport].get(m.get("key"))
                if not metric or m.get("period") not in (None,"all","full_game"):continue
                for o in m["outcomes"]:
                    price=o.get("price");point=o.get("point")
                    if o.get("name") not in ("Over","Under") or type(price) is not int or abs(price)<100 or type(point) not in (int,float) or not isinstance(o.get("description"),str) or not o["description"].strip():
                        skipped+=1;continue
                    line=Decimal(str(point))
                    if not line.is_finite() or line*2%1:skipped+=1;continue
                    pid=o.get("player_id")
                    if not isinstance(pid,str) or not re.fullmatch(r"(nba|espn):[0-9]{1,24}",pid):pid=None
                    updated=m.get("last_update")
                    try:updated=timestamp(updated).isoformat()
                    except (ValueError,TypeError):updated=None
                    row={"event_id":str(e["id"]),"sport":sport,"home_team":e["home_team"],"away_team":e["away_team"],"commence_time":start.isoformat(),"live":e.get("live") if type(e.get("live")) is bool else None,"bookmaker":b["key"],"market":m["key"],"metric":metric,"player_id":pid,"provider_name":o["description"],"side":o["name"].lower(),"line":str(line),"american_price":price,"source_updated_at":updated,"fetched_at":fetched_at,"settlement":"unverified"}
                    rid=hashlib.sha256(canonical(row)).hexdigest()
                    if rid not in seen:rows.append({"quote_id":rid,**row});seen.add(rid)
    return {"rows":rows,"events":len(raw),"skipped":skipped}
def run(sport):
    if sport not in MARKETS:raise ValueError("unsupported sport")
    with (pl.CACHE/".propline.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if not pl.KEY.is_file() or pl.KEY.stat().st_mode&0o077:raise ValueError("private key required")
        path=pl.CACHE/"propline-quota.json";day=pl.now().date().isoformat()
        q=pl.read(path,pl.ledger(day))
        if q.get("day")!=day:
            previous=q.get("blocked_until",0);q=pl.ledger(day);q["blocked_until"]=previous
        if not pl.permitted(q):raise RuntimeError("quota guard stopped request")
        kind="odds?"+urllib.parse.urlencode({"markets":",".join(MARKETS[sport]),"bookmakers":",".join(BOOKS)})
        data=pl.fetch(sport,kind,q,pl.KEY.read_text().strip(),path)
        fetched=pl.now().isoformat()
        result=normalize(sport,data,fetched)
        root=Path.home()/".local/share/sports-picker-data/odds"
        root.mkdir(parents=True,exist_ok=True,mode=0o700)
        if root.is_symlink() or root.stat().st_mode&0o077:raise ValueError("private odds directory required")
        payload={"version":1,"provider":"PropLine API","fetched_at":fetched,"source_sha256":hashlib.sha256(canonical(data)).hexdigest(),**result}
        pl.save(root/(sport+"-latest.json"),payload)
        print(sport,"events",result["events"],"quotes",len(result["rows"]),"exact_player_ids",sum(r["player_id"] is not None for r in result["rows"]),"skipped",result["skipped"],"quota remaining",q.get("provider_remaining"),flush=True)
if __name__=="__main__":
    import argparse
    p=argparse.ArgumentParser();p.add_argument("sport",choices=MARKETS);a=p.parse_args();run(a.sport)
