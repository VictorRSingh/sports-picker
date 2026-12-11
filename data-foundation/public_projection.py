"""Publish the existing public research allowlist; no raw sources, private diagnostics or API calls."""
import argparse,datetime,fcntl,json,os,tempfile
from pathlib import Path
from app_projection import ROOT
from research_refresh import FILES,validate,sha
from propline_sync import CACHE,save
DEST=ROOT.parent/"public-projection"
def publish(source=ROOT,dest=DEST,receipt=None,expected_hashes=None):
    if source.is_symlink() or not source.is_dir() or source.stat().st_mode&0o077:raise ValueError("private source directory required")
    if source.resolve()==dest.resolve():raise ValueError("distinct public destination required")
    dest.mkdir(mode=0o700,parents=True,exist_ok=True)
    if dest.is_symlink() or dest.stat().st_mode&0o077:raise ValueError("private host directory required")
    # Lock outside the mounted public directory. Staging and receipts stay outside it.
    with (dest.parent/".public-projection.lock").open("a") as lock,(source/".bundle.lock").open("a") as source_lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        fcntl.flock(source_lock,fcntl.LOCK_SH|fcntl.LOCK_NB)
        if any(p.name not in FILES or p.is_symlink() or not p.is_file() for p in dest.iterdir()):raise ValueError("unexpected public destination entry")
        with tempfile.TemporaryDirectory(dir=dest.parent,prefix=".public-stage-") as d:
            stage=Path(d)
            for name in FILES:
                p=source/name
                if p.is_symlink() or not p.is_file() or not 0<p.stat().st_size<=32*1024**2:raise ValueError("invalid source")
                raw=p.read_bytes()
                if len(raw)>32*1024**2:raise ValueError("oversized source")
                (stage/name).write_bytes(raw)
                (stage/name).chmod(0o600)
            hashes=validate(stage)
            if expected_hashes is not None and hashes!=expected_hashes:raise ValueError("publication differs from rebuild; retry local refresh")
            research=json.loads((stage/"research.json").read_text())
            odds=json.loads((stage/"odds.json").read_text())
            if research.get("version")!=1 or set(research.get("leagues",{}))!={"NBA","NFL","NHL","MLB"} or any(x.get("predictions_enabled") is not False or x.get("odds_enabled") is not False for x in research["leagues"].values()):raise ValueError("invalid research flags")
            if not isinstance(research.get("events"),list) or len(research["events"])>200 or odds.get("version")!=1 or not isinstance(odds.get("feeds"),list) or len(odds["feeds"])>2:raise ValueError("invalid public bundle shape")
            # Derive and validate the receipt before touching the public files.
            if not isinstance(research.get("generated_at"),str):raise ValueError("invalid research timestamp")
            if any(not isinstance(e.get("players"),list) for e in research["events"]):raise ValueError("invalid roster")
            if any(f.get("sport") not in ("basketball_nba","football_nfl") or not isinstance(f.get("fetched_at"),str) or not isinstance(f.get("rows"),list) or len(f["rows"])>20000 for f in odds["feeds"]):raise ValueError("invalid odds feed")
            if len({f["sport"] for f in odds["feeds"]})!=len(odds["feeds"]):raise ValueError("duplicate odds feed")
            if any(sha(source/n)!=h for n,h in hashes.items()):raise ValueError("source changed")
            previous=stage/"previous";previous.mkdir()
            for n in FILES:
                if (dest/n).exists():os.link(dest/n,previous/n)
            replaced=[]
            try:
                for n in FILES:
                    os.replace(stage/n,dest/n);replaced.append(n)
                if validate(dest)!=hashes:raise ValueError("published hash mismatch")
            except Exception:
                for n in reversed(replaced):
                    if (previous/n).exists():os.replace(previous/n,dest/n)
                    else:(dest/n).unlink(missing_ok=True)
                raise
            result={"status":"ok","published_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"sha256":hashes,"research_generated_at":research.get("generated_at"),"events":len(research["events"]),"listed_players":sum(len(e["players"]) for e in research["events"]),"odds":[{"sport":f["sport"],"fetched_at":f["fetched_at"],"quotes":len(f["rows"])} for f in odds["feeds"]],"scope":"three saved research files only; source timestamps unchanged"}
            if receipt is not None:save(receipt,result)
    print("Public projection ready: three research files only",flush=True)
    return result
def rebuild_and_publish():
    from research_refresh import refresh
    manifest=refresh()
    result=publish(receipt=CACHE/"public-projection-status.json",expected_hashes=manifest["sha256"])
    return result
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--refresh",action="store_true",help="Rebuild from saved local database and odds; no provider requests");a=p.parse_args()
    result=rebuild_and_publish() if a.refresh else publish(receipt=CACHE/"public-projection-status.json")
    print(json.dumps(result,indent=2))
