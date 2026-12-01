"""Coordinated offline rebuild from saved sources. No network requests or cron changes."""
import datetime,fcntl,hashlib,json,os,tempfile
from pathlib import Path
from app_projection import ROOT,publish as publish_research
from odds_projection import publish as publish_odds
from unified_prices import publish as publish_context
from evidence_ledger import catalog
from propline_sync import save

FILES=("research.json","odds.json","price-context.json")
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def validate(stage):
    sizes={n:(stage/n).stat().st_size for n in FILES}
    if any(n<=0 or n>32*1024**2 for n in sizes.values()):raise ValueError("projection size limit")
    data=json.loads((stage/"price-context.json").read_text())
    hashes={n:sha(stage/n) for n in FILES}
    if data.get("version")!=1 or data.get("odds_sha256")!=hashes["odds.json"] or data.get("research_sha256")!=hashes["research.json"]:raise ValueError("projection binding mismatch")
    return hashes
def refresh(root=ROOT,research=publish_research,odds=publish_odds,context=publish_context,source_catalog=catalog):
    root.mkdir(mode=0o700,parents=True,exist_ok=True)
    if root.is_symlink() or root.stat().st_mode&0o077:raise ValueError("private directory required")
    with (root/".bundle.lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        started=datetime.datetime.now(datetime.timezone.utc).isoformat()
        with tempfile.TemporaryDirectory(dir=root,prefix=".staged-") as d:
            stage=Path(d);before=source_catalog()
            research(stage);odds(stage);context(stage)
            hashes=validate(stage)
            if before!=source_catalog():raise ValueError("catalog changed; no publication")
            # Each file replacement is atomic. Readers compare input digests and reject mixed generations.
            for n in FILES:os.replace(stage/n,root/n)
            manifest={"version":1,"started_at":started,"completed_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"sha256":hashes,"source_catalog_sha256":hashlib.sha256(json.dumps(before,sort_keys=True,separators=(",",":")).encode()).hexdigest(),"scope":"saved local source snapshots; no fresh provider requests"}
            save(root/"refresh-manifest.json",manifest)
        return manifest
if __name__=="__main__":
    r=refresh();print("coordinated local refresh",r["completed_at"],"files",len(r["sha256"]),flush=True)
