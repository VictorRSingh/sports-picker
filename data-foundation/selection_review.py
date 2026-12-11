"""Inspect actual saved research records and resolve by reference; no writes to ledger."""
import argparse,json,datetime
from evidence_ledger import query,read,checked_id,catalog
from selection_ledger import verify_quote
from selection_outcomes import resolve

def record_ids(limit=100,reader=query):
    if type(limit) is not int or not 1<=limit<=500:raise ValueError("limit must be 1 to 500")
    return reader(f"""SELECT coalesce(json_agg(record_id ORDER BY recorded_at DESC,record_id),'[]') FROM
      (SELECT record_id,recorded_at FROM sports_evidence.records WHERE kind='research_selection'
       ORDER BY recorded_at DESC,record_id LIMIT {limit}) r""")

def review_one(rid,loader=read,resolver=resolve):
    checked_id(rid)
    r=loader(rid)
    if r["kind"]!="research_selection" or r["record_id"]!=rid:raise ValueError("selection identity mismatch")
    p=r["payload"];q=verify_quote(p["quote"])
    outcome=resolver(r)
    return {"record_id":rid,"recorded_at":r["recorded_at"],"timing":p["timing"],"quote":q,"archive_id":p.get("archive_id"),"wager_status":"not_recorded","outcome":outcome,"validation_eligible":False}

def review(limit=100,ids=record_ids,loader=read,resolver=resolve,source_catalog=catalog):
    before=source_catalog();out=[]
    for rid in ids(limit):out.append(review_one(rid,loader,resolver))
    if before!=source_catalog():raise ValueError("source catalog changed; rerun review")
    return {"version":1,"records":out,"scope":"research records only; observed statistics are not bookmaker settlement"}

def publish(root=None,reviewer=review):
    from app_projection import ROOT
    from propline_sync import save
    root=root or ROOT
    if root.is_symlink() or not root.is_dir() or root.stat().st_mode&0o077:raise ValueError("private export required")
    result=reviewer()
    result["generated_at"]=datetime.datetime.now(datetime.timezone.utc).isoformat()
    raw=json.dumps(result,allow_nan=False)
    if len(raw.encode())>4*1024*1024:raise ValueError("review export size limit")
    save(root/"selection-review.json",result)
    return result

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--limit",type=int,default=100);p.add_argument("--publish",action="store_true");a=p.parse_args()
    result=publish(reviewer=lambda:review(a.limit)) if a.publish else review(a.limit)
    print(json.dumps(result,indent=2,allow_nan=False))
