"""Private one-player AI evidence summary. No prices, predictions or recommendations."""
import argparse,datetime,hashlib,http.client,json,math,re,socket,stat
from pathlib import Path
from app_projection import ROOT
from propline_sync import save
SOCKET=Path.home()/".local/share/optiplex-ai/socket/gateway.sock"
TOKEN=Path.home()/".config/optiplex-ai/sports-runtime/token"
METRICS={"pts":"points","reb":"rebounds","ast":"assists","fg3m":"three-pointers","stl":"steals","blk":"blocks","passing_yards":"passing yards","passing_tds":"passing touchdowns","attempts":"pass attempts","rushing_yards":"rushing yards","carries":"carries","receiving_yards":"receiving yards","receptions":"receptions","receiving_tds":"receiving touchdowns"}
def digest(raw):return hashlib.sha256(raw).hexdigest()
def finite(x):return type(x) in (int,float) and math.isfinite(x)
def build_payload(event,player):
    if event["league"] not in ("NBA","NFL") or not player.get("historical_player_id"):raise ValueError("mapped player required")
    cutoff=datetime.date.fromisoformat(event["game_date"]).isoformat()
    if player["history_as_of_exclusive"]!=cutoff:raise ValueError("cutoff mismatch")
    notes=["Descriptive historical summaries only; sample sizes differ by metric and window."]
    facts={"scope":f'{event["league"]} historical season observations strictly before {cutoff}; all observed teams included.'}
    for metric,data in sorted(player["performance"].items()):
        if metric not in METRICS:continue
        for window,label in (("season","Season"),("last_five_appearances","Recent"),("preceding_ten_appearances","Prior")):
            d=data.get(window,{})
            n=d.get("n");mean=d.get("mean")
            if type(n) is int and n>0 and finite(mean):
                facts[metric+"_"+window]=f"{label} {METRICS[metric]}: mean {mean:.2f}, sample {n} observed appearances."
        recent=data.get("last_five_appearances",{});prior=data.get("preceding_ten_appearances",{})
        if all(type(d.get("n")) is int and d["n"]>=3 and finite(d.get("mean")) for d in (recent,prior)):
            delta=round(recent["mean"]-prior["mean"],2)
            direction="higher" if delta>0 else "lower"
            notes.append(f"Recent {METRICS[metric]} mean is {abs(delta):.2f} {direction} than prior window." if delta else f"Recent and prior {METRICS[metric]} means are equal at two-decimal precision.")
    advanced=player.get("advanced",{})
    for key,label in (("minutes","Minutes"),("offensive_snaps","Offensive snaps"),("targets","Targets"),("carries","Carries")):
        w=advanced.get("workload",{}).get(key,{})
        r=w.get("recent",{});p=w.get("prior",{})
        if all(type(x.get("n")) is int and x["n"]>=3 and finite(x.get("mean")) for x in (r,p)):
            notes.append(f"{label}: recent mean {r['mean']:.2f} across {r['n']} observations; prior mean {p['mean']:.2f} across {p['n']} observations.")
    if len(facts)==1:raise ValueError("no eligible observations")
    return {"verified_evidence":facts,"approved_notes":notes,"unknowns":["Current participation and current team are not independently verified.","Future performance, matchup-specific effects and prediction accuracy are unknown."]}
class UnixHTTP(http.client.HTTPConnection):
    def connect(self):
        self.sock=socket.socket(socket.AF_UNIX,socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout);self.sock.connect(str(SOCKET))
def request(data,mode):
    st=TOKEN.lstat()
    if not stat.S_ISREG(st.st_mode) or TOKEN.parent.stat().st_mode&0o077:raise ValueError("private scoped token path required")
    token=TOKEN.read_text().strip()
    if len(token)<32 or not token.isascii() or any(c.isspace() for c in token):raise ValueError("invalid token")
    c=UnixHTTP("localhost",timeout=120)
    try:
        c.request("POST","/v1/assist",body=json.dumps({"role":"sports-analyst","data":data,"mode":mode,"variant":"q4","profile":"compact"}),headers={"Content-Type":"application/json","Authorization":"Bearer "+token})
        r=c.getresponse()
        if r.status!=200:raise RuntimeError("gateway request failed: "+str(r.status))
        b=r.read(65537)
        if len(b)>65536:raise ValueError("gateway response too large")
        return json.loads(b)
    finally:c.close()
def verify_result(r,data,mode):
    if r.get("api_version")!="1" or r.get("role")!="sports-analyst":raise ValueError("gateway response mismatch")
    expected=data["verified_evidence"]
    result=r.get("result",{})
    if result.get("evidence_ids")!=list(expected):raise ValueError("gateway evidence IDs mismatch")
    authoritative="Evidence: "+"; ".join(expected.values())+"\nUncertainty: "+"; ".join(data["unknowns"])+"\nInterpretation: "+"; ".join(data["approved_notes"])
    if result.get("analysis")!=authoritative:raise ValueError("gateway facts mismatch")
    # Do not publish generative prose automatically: gateway validation is not full factuality verification.
    return {"analysis":authoritative,"draft_status":r.get("draft_status"),"validation_errors":r.get("validation_errors",[]),"draft_published":False,"mode":mode}
def generate(league,event_id,player_id,mode="strict",transport=request):
    if league not in ("NBA","NFL") or not re.fullmatch(r"[0-9]{1,24}",event_id) or not re.fullmatch(r"(nba|espn):[0-9]{1,24}",player_id):raise ValueError("invalid IDs")
    raw=(ROOT/"price-context.json").read_bytes()
    if len(raw)>32*1024**2:raise ValueError("context too large")
    context=json.loads(raw)
    events=[e for e in context["events"] if e["league"]==league and e["event_id"]==event_id]
    if len(events)!=1:raise ValueError("event unavailable")
    players=[p for p in events[0]["players"] if p["provider_player_id"]==player_id]
    if len(players)!=1:raise ValueError("player unavailable")
    data=build_payload(events[0],players[0])
    result=verify_result(transport(data,mode),data,mode)
    if digest((ROOT/"price-context.json").read_bytes())!=digest(raw):raise ValueError("context changed during request")
    record={"version":1,"league":league,"event_id":event_id,"player_id":player_id,"context_sha256":digest(raw),"generated_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"verified_evidence":data["verified_evidence"],**result}
    save(ROOT/"ai-summary.json",record)
    print("summary",league,event_id,player_id,"facts",len(data["verified_evidence"]),"draft_status",result["draft_status"],"published",result["draft_published"],flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("league",choices=("NBA","NFL"));p.add_argument("event_id");p.add_argument("player_id");p.add_argument("--mode",choices=("strict","draft"),default="strict");a=p.parse_args();generate(a.league,a.event_id,a.player_id,a.mode)
