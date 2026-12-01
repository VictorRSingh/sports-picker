"""Publish only read-only public research projections; never copy private ledger or credentials."""
import json,os,tempfile
from pathlib import Path
from app_projection import ROOT
from research_refresh import FILES,validate,sha
DEST=ROOT.parent/"public-projection"
def publish(source=ROOT,dest=DEST):
    dest.mkdir(mode=0o700,parents=True,exist_ok=True)
    if dest.is_symlink() or dest.stat().st_mode&0o077:raise ValueError("private host directory required")
    with tempfile.TemporaryDirectory(dir=dest,prefix=".staged-") as d:
        stage=Path(d)
        for name in FILES:
            p=source/name
            if p.is_symlink() or p.stat().st_size>32*1024**2:raise ValueError("invalid source")
            (stage/name).write_bytes(p.read_bytes())
            (stage/name).chmod(0o600)
        hashes=validate(stage)
        if any(sha(source/n)!=h for n,h in hashes.items()):raise ValueError("source changed")
        for name in FILES:os.replace(stage/name,dest/name)
    print("Public projection ready: three research files only",flush=True)
if __name__=="__main__":publish()
