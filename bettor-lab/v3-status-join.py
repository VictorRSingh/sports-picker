"""Offline participation crosswalk for historical NBA game rows.
No database writes, forecasts or automatic injury inference.
"""
import collections, datetime as dt, re
def game_id(value):
    value=str(value)
    return value.zfill(10) if re.fullmatch(r"\d{1,10}",value) else None
def day(value):
    return dt.date.fromisoformat(str(value))
def build_index(games,teams,statuses,season,cutoff):
    cutoff=day(cutoff)
    team_map={}
    abbrevs=set()
    for r in teams:
        if r["season"]!=season:raise ValueError("team season mismatch")
        if r["is_nba"] is not True:continue
        tid=str(r["team_id"]); abbr=r["nba_abbrev"]
        if not re.fullmatch(r"[1-9]\d*",tid) or not re.fullmatch(r"[A-Z]{2,3}",abbr or "") or tid in team_map or abbr in abbrevs:raise ValueError("ambiguous NBA team")
        team_map[tid]=abbr;abbrevs.add(abbr)
    by_id={};by_match=collections.defaultdict(list)
    for r in games:
        if r["season"]!=season:raise ValueError("game season mismatch")
        if r["game_type"]!="regular_season" or day(r["game_date"])>=cutoff:continue
        gid=game_id(r["game_id"]);home=team_map.get(str(r["home_team_id"]));away=team_map.get(str(r["away_team_id"]))
        if not gid or not gid.startswith("002") or not home or not away or home==away:continue
        if gid in by_id:raise ValueError("duplicate game")
        k=(day(r["game_date"]),tuple(sorted((home,away))))
        by_id[gid]=k;by_match[k].append(gid)
    evidence={}
    for r in statuses:
        if r["season"]!=season:raise ValueError("status season mismatch")
        gid=game_id(r["game_id"]);pid=str(r["player_id"])
        if gid not in by_id:continue
        team=team_map.get(str(r["team_id"]))
        if team not in by_id[gid][1] or not re.fullmatch(r"[1-9]\d*",pid):raise ValueError("status identity mismatch")
        key=(gid,pid)
        if key in evidence:raise ValueError("duplicate status")
        state="unknown"
        if r["played"] is True and r["in_box_score"] is True and r["status"]=="played":state="observed"
        elif r["played"] is False and r["in_box_score"] is True and r["status"] in ("dnp","dnd","nwt","inactive") and isinstance(r["comment"],str) and r["comment"].strip():state="explicit_nonparticipation"
        elif r["played"] is False and r["in_box_score"] is False and r["status"]=="inactive":state="roster_inferred_inactive"
        evidence[key]={"team":team,"state":state,"reason":r["reason"] if state=="explicit_nonparticipation" else None}
    return by_id,by_match,evidence
def match_history(row,teammate_id,index):
    by_id,by_match,evidence=index
    if row.get("participation")!="observed" or row.get("identity_status") in (None,"unresolved","name_conflict"):return {"state":"unknown","why":"subject history not verified"}
    team=row.get("team");opp=row.get("opponent");pid=str(row["player_id"]);tid=str(teammate_id)
    if not team or not opp or team==opp or pid==tid:return {"state":"unknown","why":"invalid matchup or identity"}
    k=(day(row["game_date"]),tuple(sorted((team,opp))))
    raw=str(row["game_id"]);gid=game_id(raw)
    if gid:
        if by_id.get(gid)!=k:return {"state":"unknown","why":"NBA game mismatch"}
    elif raw.startswith("pl-") and len(by_match.get(k,[]))==1:
        gid=by_match[k][0]
    else:return {"state":"unknown","why":"unmatched or ambiguous game"}
    subject=evidence.get((gid,pid))
    if not subject or subject["team"]!=team or subject["state"]!="observed":return {"state":"unknown","why":"subject participation not corroborated"}
    other=evidence.get((gid,tid))
    if not other or other["team"]!=team:return {"state":"unknown","why":"teammate record missing or team mismatch"}
    return {**other,"nbaGameId":gid}
