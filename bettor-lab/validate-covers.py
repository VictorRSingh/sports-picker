"""Offline Covers cross-source audit. No ticket generation or source mutation."""
import argparse, collections, datetime as dt, hashlib, json, re, unicodedata
from pathlib import Path
from zoneinfo import ZoneInfo

ET=ZoneInfo("America/Toronto")
UTC=dt.timezone.utc
METRICS={"points-scored":"pts","total-rebounds":"reb","total-assists":"ast","3-pointers-made":"fg3m","total-steals":"stl","total-blocks":"blk","points":"pts","rebounds":"reb","assists":"ast","steals":"stl","blocks":"blk"}
def norm(s):
    s=unicodedata.normalize("NFKD",str(s))
    return re.sub(r"[^a-z0-9]","",s.lower())
def name(s):
    return norm(re.sub(r"\s*\([A-Z]{2,4}\)\s*$","",str(s)))
def instant(s):
    t=dt.datetime.fromisoformat(s.replace("Z","+00:00"))
    if t.tzinfo is None: raise ValueError("missing time zone")
    return t
def team_matches(label, team):
    a=norm(label)
    b=norm(team)
    # Exact, team-specific provider aliases; never collapse the two LA teams.
    aliases={"lalakers":"losangeleslakers","laclippers":"losangelesclippers"}
    a=aliases.get(a,a);b=aliases.get(b,b)
    # Covers uses city labels; exact full team or leading city only.
    return bool(a) and (a==b or (len(a)>=4 and b.startswith(a)))
def fresh(t, now):
    return dt.timedelta(0)<=now-t<=dt.timedelta(hours=1)
def audit(source, covers, now):
    day=source["date"]
    if covers["day"]!=day or now.astimezone(ET).date().isoformat()!=day:raise ValueError("capture date mismatch")
    roster=collections.defaultdict(list)
    for g in source["lineups"]["payload"]["games"]:
        if g.get("game_date")!=day:continue
        for t in g.get("teams",[]):
            for p in t.get("players",[]):
                pid=p.get("player_id")
                if pid in source["crosswalk"]:roster[pid].append((g,p,t))
    quotes=collections.defaultdict(list)
    aliases=collections.defaultdict(set)
    for q in source["odds"]["rows"]:
        if q.get("player_id") not in roster or instant(q["commence_time"]).astimezone(ET).date().isoformat()!=day:continue
        quotes[(q["player_id"],str(q["event_id"]))].append(q)
        aliases[q["player_id"]].add(name(q.get("provider_name","")))
    reasons=collections.Counter()
    market_ids=collections.Counter()
    lines=[]
    valid_players=set()
    counts=collections.Counter(e["playerId"] for e in covers["entries"])
    for e in covers["entries"]:
        pid=e["playerId"]
        try:
            if counts[pid]!=1:raise ValueError("duplicate Covers player")
            if len(roster[pid])!=1:raise ValueError("ambiguous lineup identity")
            g,p,t=roster[pid][0]
            if name(e["name"]) not in aliases[pid]|{name(p.get("player_name",""))}:raise ValueError("player name mismatch")
            if source["crosswalk"][pid]!=pid.removeprefix("nba:"):raise ValueError("player ID mismatch")
            eid=str(g["event_id"]);qs=quotes[(pid,eid)]
            starts={instant(q["commence_time"]) for q in qs}
            teams={(q["away_team"],q["home_team"]) for q in qs}
            if len(starts)!=1 or len(teams)!=1:raise ValueError("ambiguous source event")
            start=next(iter(starts));away,home=next(iter(teams))
            ev=e["event"]
            if not re.fullmatch(r"/sport/basketball/nba/matchup/\d+/picks(?:#props)?",ev.get("eventPath") or ""):raise ValueError("missing Covers matchup identity")
            if dt.datetime.strptime(ev["gameDate"],"%b %d, %Y").date().isoformat()!=day:raise ValueError("wrong Covers date")
            labels=ev["teams"]
            if len(labels)!=2 or norm(labels[0])==norm(labels[1]):raise ValueError("ambiguous Covers teams")
            forward=team_matches(labels[0],away) and team_matches(labels[1],home)
            reverse=team_matches(labels[1],away) and team_matches(labels[0],home)
            if forward==reverse:raise ValueError("Covers matchup mismatch or ambiguity")
            hm=re.fullmatch(r"(\d{1,2}:\d{2}) ET",ev["gameTime"])
            if not hm:raise ValueError("unrecognized game time")
            cover_start=dt.datetime.combine(dt.date.fromisoformat(day),dt.time.fromisoformat(hm[1].zfill(5)),ET)
            if abs(start-cover_start)>dt.timedelta(minutes=15):raise ValueError("game start mismatch")
            if start-now<dt.timedelta(hours=2):raise ValueError("less than two hours to game")
            fetched=instant(e["fetchedAt"])
            stamp=dt.datetime.strptime(ev["lastUpdated"]+" "+day[:4],"%a, %b %d %H:%M ET %Y").replace(tzinfo=ET)
            if stamp>fetched or not fresh(fetched,now) or not fresh(stamp,now):raise ValueError("stale or invalid Covers timestamps")
        except (ValueError,KeyError,TypeError) as err:
            reasons[str(err)]+=1;continue
        valid_players.add(pid)
        for m in e.get("mainLines",[]):
            market_ids[m["marketId"]]+=1
            metric=METRICS.get(m["marketId"])
            if not metric:continue
            line=float(m["line"])
            if line<0 or line%1!=.5 or m["bookCount"]<3 or m["bookCount"]<=m["totalBooks"]/2:continue
            relevant=[q for q in qs if q["metric"]==metric and float(q["line"])==line]
            books=collections.defaultdict(set)
            for q in relevant:
                try:
                    if q.get("live") is False and fresh(instant(q["source_updated_at"]),now) and fresh(instant(q["fetched_at"]),now) and instant(q["source_updated_at"])<=instant(q["fetched_at"]):
                        books[q["bookmaker"]].add(q["side"])
                except (ValueError,TypeError,AttributeError):continue
            lines.append({"playerId":pid,"eventId":eid,"metric":metric,"line":line,"coversPath":ev["eventPath"],"coversBookCount":m["bookCount"],"coversTotalBooks":m["totalBooks"],"coversUpdatedAt":stamp.isoformat(),"coversFetchedAt":fetched.isoformat(),"propLinePairedBooks":sorted(k for k,v in books.items() if {"over","under"}<=v),"explicitProlinePlusListed":bool(m["prolinePlusListed"])})
    return {"day":day,"asOf":now.isoformat(),"sourceCaptureFresh":fresh(instant(source["generated_at"]),now),"lineupPlayerIds":len(roster),"coversPlayerIds":len(counts),"verifiedPlayerIds":len(valid_players),"rejectedPlayers":dict(reasons),"marketIds":dict(market_ids),"verifiedSupportedLines":len(lines),"linesWithPairedPropLineQuotes":sum(bool(x["propLinePairedBooks"]) for x in lines),"linesWithThreePairedPropLineBooks":sum(len(x["propLinePairedBooks"])>=3 for x in lines),"explicitProlinePlusLines":sum(x["explicitProlinePlusListed"] for x in lines),"lines":lines}
if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("source",type=Path);parser.add_argument("covers",type=Path);parser.add_argument("output",type=Path)
    a=parser.parse_args()
    raw=a.source.read_bytes();ref=a.covers.read_bytes()
    result=audit(json.loads(raw),json.loads(ref),dt.datetime.now(UTC))
    result["sourceSha256"]=hashlib.sha256(raw).hexdigest();result["coversSha256"]=hashlib.sha256(ref).hexdigest()
    with a.output.open("x") as f:json.dump(result,f,indent=2,allow_nan=False)
    print(json.dumps({k:v for k,v in result.items() if k!="lines"},indent=2))
