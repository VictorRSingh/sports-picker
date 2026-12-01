"""Private timestamped research evidence and manual decimal-price archive.

Not a sportsbook client. No recommendations, wagers, settlement or live forecasts.
"""
import argparse,datetime,decimal,hashlib,json,re,subprocess
from coverage_audit import query
from matchup_evidence import report,SPORTS,NBA_METRICS,NFL_METRICS
MAX_BYTES=24*1024*1024
UTC=datetime.timezone.utc
def now():return datetime.datetime.now(UTC)
def canonical(payload):
    data=json.dumps(payload,sort_keys=True,separators=(",",":"),ensure_ascii=True,allow_nan=False).encode()
    if len(data)>MAX_BYTES:raise ValueError("evidence size limit")
    return data
def digest(payload):return hashlib.sha256(canonical(payload)).hexdigest()
def checked_id(value):
    if not isinstance(value,str) or not re.fullmatch(r"[0-9a-f]{64}",value):raise ValueError("invalid archive ID")
    return value
def timestamp(value):
    if not isinstance(value,str):raise ValueError("timestamp must be ISO 8601 with offset")
    dt=datetime.datetime.fromisoformat(value.replace("Z","+00:00"))
    if dt.tzinfo is None:raise ValueError("timestamp offset required")
    return dt.astimezone(UTC)
def decimal_text(value,field):
    if not isinstance(value,str) or not re.fullmatch(r"-?[0-9]{1,6}(?:\.[0-9]{1,4})?",value):raise ValueError("invalid "+field)
    d=decimal.Decimal(value)
    return format(d.normalize(),"f")
def save(payload,executor=None):
    if payload.get("kind") not in ("matchup_snapshot","manual_quote","outcome_snapshot","research_selection"):raise ValueError("unsupported record")
    data=canonical(payload);rid=hashlib.sha256(data).hexdigest()
    # Encode bytes, not user strings, into SQL. Send via stdin to avoid argv size limits.
    sql=f"""BEGIN;
    INSERT INTO sports_evidence.records(record_id,kind,payload)
    SELECT '{rid}',p::jsonb->>'kind',p FROM (SELECT convert_from(decode('{data.hex()}','hex'),'UTF8') p) q
    ON CONFLICT(record_id) DO NOTHING;
    SELECT json_build_object('record_id',record_id,'kind',kind,'recorded_at',recorded_at)
    FROM sports_evidence.records WHERE record_id='{rid}' AND payload=convert_from(decode('{data.hex()}','hex'),'UTF8');
    COMMIT;"""
    if executor is not None:return executor(sql)
    r=subprocess.run(["docker","exec","-i","sports-data-db","psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","sports_owner","-d","sports_data"],input=sql,text=True,capture_output=True,check=True,timeout=120)
    return json.loads(r.stdout)
def read(record_id,reader=None):
    rid=checked_id(record_id)
    r=(reader or query)(f"SELECT coalesce((SELECT json_build_object('record_id',record_id,'kind',kind,'recorded_at',recorded_at,'payload',payload) FROM sports_evidence.records WHERE record_id='{rid}'),'null'::json)")
    if r is None:raise ValueError("archive not found")
    data=r["payload"].encode()
    if hashlib.sha256(data).hexdigest()!=rid:raise ValueError("archive digest mismatch")
    r["payload"]=json.loads(data)
    return r
def catalog():
    return query("SELECT coalesce(json_agg(r ORDER BY schema_name),'[]') FROM (SELECT schema_name,sha256,imported_at FROM sports_catalog.snapshots) r")
def capture(league,event_id):
    started=now();before=catalog()
    bundle=report(league,event_id,include_inputs=True)
    after=catalog();finished=now()
    if before!=after:raise ValueError("source catalog changed during capture; retry after refresh")
    payload={"version":1,"kind":"matchup_snapshot","capture_started_at":started.isoformat(),"capture_finished_at":finished.isoformat(),
             "validation_eligible":False,"eligibility_reason":"Verified event start time and prospective validation protocol not available",
             "source_catalog":before,"bundle":bundle}
    return save(payload)
def quote_payload(archive,player_id,metric,operator,line,price,market_label,observed_at=None,clock=None,market_scope="unspecified",bookmaker_event_id=None):
    clock=clock or now()
    if archive["kind"]!="matchup_snapshot":raise ValueError("matchup archive required")
    parent=archive["payload"];r=parent["bundle"]["report"]
    if r["league"] not in SPORTS:raise ValueError("unsupported league")
    matches=[p for p in r["players"] if p["provider_player_id"]==player_id]
    if len(matches)!=1:raise ValueError("player absent or ambiguous in archive")
    p=matches[0]
    allowed=NBA_METRICS if r["league"]=="NBA" else NFL_METRICS.get(p["position"],())
    if metric not in allowed:raise ValueError("unsupported metric for archived player")
    if operator not in ("at_least","at_most","over","under"):raise ValueError("unsupported threshold operator")
    line=decimal_text(line,"threshold");price=decimal_text(price,"decimal price")
    n=decimal.Decimal(line);o=decimal.Decimal(price)
    if n<0 and metric not in ("rushing_yards","receiving_yards","passing_yards"):raise ValueError("negative count threshold")
    if (n*2)%1 or (operator in ("at_least","at_most") and n%1):raise ValueError("only integer or half lines; inclusive alternates require integers")
    if o<=1:raise ValueError("decimal price must exceed one")
    if not isinstance(market_label,str) or not 1<=len(market_label.strip())<=160 or any(ord(c)<32 for c in market_label):raise ValueError("invalid source market label")
    if market_scope not in ("full_game","unspecified"):raise ValueError("unsupported market scope")
    if bookmaker_event_id is not None and (not isinstance(bookmaker_event_id,str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,64}",bookmaker_event_id)):raise ValueError("invalid bookmaker event ID")
    observed=timestamp(observed_at) if observed_at is not None else None
    if observed is not None and observed>clock:raise ValueError("observed timestamp is in the future")
    return {"version":1,"kind":"manual_quote","archive_id":checked_id(archive["record_id"]),"league":r["league"],"provider_event_id":r["event_id"],
            "game_date":r["game_date"],"provider_player_id":player_id,"historical_player_id":p["historical_player_id"],"team":p["team"],
            "bookmaker":"OLG PROLINE+","bookmaker_event_id_user_supplied":bookmaker_event_id,"market_scope":market_scope,"overtime_rule":"unverified","source":"manual_user_entry","market_label":market_label.strip(),"metric":metric,"operator":operator,
            "threshold":line,"decimal_price":price,"observed_at_user_supplied":observed.isoformat() if observed else None,
            "entered_at":clock.isoformat(),"settlement":"unverified; equality, void and participation rules require bookmaker verification",
            "validation_eligible":False,"eligibility_reason":"Manual quote and archived event timing not independently verified"}
def main():
    parser=argparse.ArgumentParser();subs=parser.add_subparsers(dest="action",required=True)
    a=subs.add_parser("capture");a.add_argument("league",choices=SPORTS);a.add_argument("event_id")
    a=subs.add_parser("quote");a.add_argument("archive_id");a.add_argument("player_id");a.add_argument("metric");a.add_argument("operator",choices=("at_least","at_most","over","under"));a.add_argument("line");a.add_argument("price");a.add_argument("market_label");a.add_argument("--observed-at");a.add_argument("--scope",choices=("full_game","unspecified"),default="unspecified");a.add_argument("--bookmaker-event-id")
    a=subs.add_parser("verify");a.add_argument("record_id")
    args=parser.parse_args()
    if args.action=="capture":result=capture(args.league,args.event_id)
    elif args.action=="quote":result=save(quote_payload(read(args.archive_id),args.player_id,args.metric,args.operator,args.line,args.price,args.market_label,args.observed_at,market_scope=args.scope,bookmaker_event_id=args.bookmaker_event_id))
    else:
        record=read(args.record_id)
        result={k:v for k,v in record.items() if k!="payload"};result["digest_verified"]=True
    print(json.dumps(result,indent=2))
if __name__=="__main__":main()
