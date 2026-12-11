"""Stage validated recent NBA games from PropLine; no production DB or scheduler changes."""
import argparse,datetime,fcntl,json,math,sqlite3,tempfile,time,os
from collections import defaultdict
from pathlib import Path
import propline_sync as pl
from propline_nba_probe import SPORT,CORE,ZONE,event_date,select_events,inspect

# Freeze the archive boundary for this staged migration. Do not move it as LUMA refreshes.
CUTOFF=datetime.date(2026,11,29)
TEAMS=dict(zip(
 "Atlanta Hawks|Boston Celtics|Brooklyn Nets|Charlotte Hornets|Chicago Bulls|Cleveland Cavaliers|Dallas Mavericks|Denver Nuggets|Detroit Pistons|Golden State Warriors|Houston Rockets|Indiana Pacers|Los Angeles Clippers|Los Angeles Lakers|Memphis Grizzlies|Miami Heat|Milwaukee Bucks|Minnesota Timberwolves|New Orleans Pelicans|New York Knicks|Oklahoma City Thunder|Orlando Magic|Philadelphia 76ers|Phoenix Suns|Portland Trail Blazers|Sacramento Kings|San Antonio Spurs|Toronto Raptors|Utah Jazz|Washington Wizards".split("|"),
 "ATL BOS BKN CHA CHI CLE DAL DEN DET GSW HOU IND LAC LAL MEM MIA MIL MIN NOP NYK OKC ORL PHI PHX POR SAC SAS TOR UTA WAS".split()))
TEAMS["LA Clippers"]="LAC";TEAMS["LA Lakers"]="LAL"
ALIASES={"BRK":"BKN","PHO":"PHX","NO":"NOP","NY":"NYK","GS":"GSW","SA":"SAS","UTAH":"UTA","WSH":"WAS"}
MAP={"minutes":"min","points":"pts","rebounds":"reb","assists":"ast","threes":"fg3m","steals":"stl","blocks":"blk","turnovers":"tov","field_goals_made":"fgm","field_goals_attempted":"fga","threes_attempted":"fg3a","free_throws_made":"ftm","free_throws_attempted":"fta","offensive_rebounds":"oreb","defensive_rebounds":"dreb","personal_fouls":"pf"}
def rows(event,data):
    info=inspect(event,data)
    if not info["sample_complete"]:raise ValueError("incomplete box score")
    home,away=TEAMS[event["home_team"]],TEAMS[event["away_team"]]
    if home==away:raise ValueError("invalid teams")
    players={}
    for item in data["stats"]:
        if not item.get("player_name"):continue
        pid=item["player_id"];team=ALIASES.get(item["team_abbr"],item["team_abbr"])
        if team not in (home,away):raise ValueError("unexpected team")
        entry=players.setdefault(pid,{"team":team,"stats":{}})
        if entry["team"]!=team:raise ValueError("player team conflict")
        entry["stats"][item["stat_type"]]=item["stat_value"]
    totals=defaultdict(float);minutes=defaultdict(float);out=[]
    for pid,entry in players.items():
        team=entry["team"];stats=entry["stats"];opp=away if team==home else home
        if any(k not in stats or stats[k]<0 for k in CORE):raise ValueError("missing or negative core stat")
        if any(not float(stats[k]).is_integer() for k in CORE if k!="minutes"):raise ValueError("fractional counting stat")
        if "field_goals_made" in stats and "free_throws_made" in stats and 2*stats["field_goals_made"]+stats["threes"]+stats["free_throws_made"]!=stats["points"]:raise ValueError("player scoring identity mismatch")
        totals[team]+=stats["points"];minutes[team]+=stats["minutes"]
        metrics={**stats,**{short:stats[long] for long,short in MAP.items() if long in stats}}
        out.append((2027,"pl-"+str(event["id"]),pid.removeprefix("nba:"),str(event_date(event)),team,opp,int(team==home),"W" if (event["home_score"]>event["away_score"])==(team==home) else "L",json.dumps(metrics,allow_nan=False)))
    if totals[home]!=event["home_score"] or totals[away]!=event["away_score"]:raise ValueError("ordered team score mismatch")
    # Five players for 48 minutes plus five minutes per overtime. Allow provider rounding.
    m=minutes[home];periods=round((m-240)/25)
    if periods<0 or abs(m-(240+25*periods))>.5 or abs(minutes[away]-m)>.5:raise ValueError("team minutes mismatch")
    return out
def build(events,validated,dest):
    with tempfile.TemporaryDirectory(dir=dest.parent) as d:
        stage=Path(d)/dest.name
        with sqlite3.connect(stage) as c:
            c.execute("CREATE TABLE player_game(season INTEGER,game_id TEXT,player_id TEXT,game_date TEXT,team TEXT,opponent TEXT,home INTEGER,result TEXT,metrics TEXT NOT NULL,PRIMARY KEY(game_id,player_id,team))")
            c.execute("CREATE TABLE source(url TEXT,attribution TEXT,archive_cutoff TEXT,fetched_at TEXT,coverage TEXT,expected_games INTEGER)")
            c.execute("CREATE TABLE events(game_id TEXT PRIMARY KEY,game_date TEXT,home TEXT,away TEXT,home_score INTEGER,away_score INTEGER)")
            for e in events:
                eid=str(e["id"])
                c.executemany("INSERT INTO player_game VALUES(?,?,?,?,?,?,?,?,?)",validated[eid])
                c.execute("INSERT INTO events VALUES(?,?,?,?,?,?)",("pl-"+eid,str(event_date(e)),TEAMS[e["home_team"]],TEAMS[e["away_team"]],e["home_score"],e["away_score"]))
            c.execute("INSERT INTO source VALUES(?,?,?,?,?,?)",(pl.BASE+SPORT+"/events/{id}/stats","PropLine API",str(CUTOFF),pl.now().isoformat(),"provider-listed final games; independent schedule completeness unverified",len(events)))
            if c.execute("PRAGMA integrity_check").fetchone()[0]!="ok":raise ValueError("integrity check failed")
            count=c.execute("SELECT count(*) FROM player_game").fetchone()[0]
        os.replace(stage,dest)
    return count
def run():
    today=pl.now().astimezone(ZONE).date()
    report={"checked_at":pl.now().isoformat(),"archive_cutoff":str(CUTOFF),"scope":"private staged gap; no production publication","errors":[]}
    reportpath=pl.CACHE/"propline-nba-backfill-status.json"
    with (pl.CACHE/".propline.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        try:
            # Initial migration only; do not silently miss old games after scores window expires.
            if not 0<(today-CUTOFF).days<=8:raise ValueError("initial gap outside eight-day score window; review date-range coverage")
            if not pl.KEY.is_file() or pl.KEY.stat().st_mode&0o077:raise ValueError("private key required")
            key=pl.KEY.read_text().strip()
            if not key:raise ValueError("empty key")
            day=pl.now().date().isoformat();path=pl.CACHE/"propline-quota.json";q=pl.read(path,pl.ledger(day))
            if q.get("day")!=day:
                previous=q.get("blocked_until",0);q=pl.ledger(day);q["blocked_until"]=previous
            events=select_events(pl.fetch(SPORT,"scores?days_from=8",q,key,path),CUTOFF,today)
            report["listed_games"]=len(events)
            report["dates"]=sorted({str(event_date(e)) for e in events})
            if not events or len(events)>100:raise ValueError("unexpected event count")
            validated={};reused=0
            for e in events:
                eid=str(e["id"]);cache=pl.CACHE/("propline-nba-probe-event-"+eid+".json")
                try:
                    if cache.exists():
                        try:
                            validated[eid]=rows(e,pl.read(cache,None));reused+=1;continue
                        except (ValueError,KeyError,TypeError):pass
                    time.sleep(.5)
                    raw=pl.fetch(SPORT,"events/"+eid+"/stats",q,key,path)
                    validated[eid]=rows(e,raw)
                    pl.save(cache,raw)
                except Exception as exc:
                    report["errors"].append({"event_id":eid,"type":type(exc).__name__,"reason":str(exc)[:150] if isinstance(exc,(ValueError,KeyError)) else None,"http_status":getattr(exc,"code",None)})
                    if getattr(exc,"code",None) in (401,403,429) or not pl.permitted(q):break
            report.update(validated_games=len(validated),reused_games=reused,player_games=sum(map(len,validated.values())),quota_remaining=q.get("provider_remaining"))
            if len(validated)==len(events) and not report["errors"]:
                report["player_games"]=build(events,validated,pl.CACHE/"propline-nba-staged.sqlite")
                report["latest_game"]=max(report["dates"])
                report["status"]="staged"
            else:report["status"]="review_required"
        except Exception as exc:
            report["errors"].append({"type":type(exc).__name__,"reason":str(exc)[:150] if isinstance(exc,(ValueError,KeyError)) else None,"http_status":getattr(exc,"code",None)})
            report["status"]="failed"
        finally:pl.save(reportpath,report)
    print(json.dumps(report,indent=2))
    return int(report["status"]!="staged")
if __name__=="__main__":raise SystemExit(run())
