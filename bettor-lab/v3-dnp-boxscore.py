"""Offline parser for retained NBA liveData final boxscore JSON.
No network access, no database changes. Missing players are never inferred absent.
"""
import re
def parse_boxscore(payload, game_id, home, away):
    g=payload.get("game",{})
    if not re.fullmatch(r"\d{10}",game_id) or g.get("gameId")!=game_id or g.get("gameStatus")!=3 or home==away:
        raise ValueError("unverified final game")
    seen=set();out=[]
    for key,expected in (("homeTeam",home),("awayTeam",away)):
        team=g.get(key,{})
        if team.get("teamTricode")!=expected or not isinstance(team.get("players"),list) or not team["players"]:
            raise ValueError("unverified team roster")
        for p in team["players"]:
            pid=p.get("personId")
            if type(pid) is not int or pid<=0 or pid in seen:raise ValueError("ambiguous player identity")
            seen.add(pid)
            played=p.get("played")
            reason=p.get("notPlayingReason")
            mins=p.get("statistics",{}).get("minutes")
            zero= isinstance(mins,str) and re.fullmatch(r"PT(?:0+M)?(?:0+(?:\.0+)?S)?",mins) is not None and mins!="PT"
            state="unknown"
            if played=="1" and isinstance(mins,str) and re.fullmatch(r"PT(?:\d+M)?(?:\d+(?:\.\d+)?S)?",mins) and mins!="PT" and not zero:state="observed"
            elif played=="0" and zero and isinstance(reason,str) and reason.strip():state="explicit_nonparticipation"
            out.append({"gameId":game_id,"playerId":str(pid),"team":expected,"state":state,"reason":reason if state=="explicit_nonparticipation" else None,"source":"NBA liveData final boxscore"})
    return out
