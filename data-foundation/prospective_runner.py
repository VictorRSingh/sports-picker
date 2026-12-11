"""Coordinated local-only shadow capture. No provider calls or public writes."""
import argparse,collections,fcntl,json
from prospective_capture import ARCHIVE,capture,persist
from prospective_score import load_snapshot
from evidence_ledger import now
from propline_sync import save

def run(record=False, capturer=capture, writer=persist, root=ARCHIVE):
    payload=capturer()
    result={"checked_at":now().isoformat(),"eligible":len(payload["records"]),
            "exclusions":dict(collections.Counter(r["reason"] for r in payload["excluded"])),
            "model_exclusions":payload["model_exclusions"],"recorded":False,
            "prediction_display_allowed":False}
    if record and payload["records"]:
        path=writer(payload,root)
        load_snapshot(path)
        result.update(recorded=True,snapshot=path.name)
    return result

def main(record=False):
    if not record:return run()
    ARCHIVE.mkdir(mode=0o700,exist_ok=True)
    if ARCHIVE.is_symlink() or ARCHIVE.stat().st_mode&0o077:raise ValueError("private archive required")
    with (ARCHIVE/".runner.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        result=run(True)
        save(ARCHIVE/"runner-status.json",result)
        return result

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--record",action="store_true");a=p.parse_args()
    print(json.dumps(main(a.record),indent=2))
