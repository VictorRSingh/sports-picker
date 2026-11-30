"""Private daily PostgreSQL logical backups with bounded retention."""
import argparse,datetime,fcntl,os,subprocess,tempfile
from pathlib import Path
from zoneinfo import ZoneInfo
ROOT=Path.home()/".local/share/sports-picker-data/backups"
def run(scheduled=False):
    now=datetime.datetime.now(datetime.timezone.utc)
    if scheduled and now.astimezone(ZoneInfo("America/Toronto")).hour!=3:return
    ROOT.mkdir(parents=True,exist_ok=True,mode=0o700)
    if ROOT.stat().st_mode&0o077:raise ValueError("backup directory must be private")
    with (ROOT/".backup.lock").open("a") as lock:
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:return
        dest=ROOT/("sports-data-"+now.strftime("%Y%m%dT%H%M%SZ")+".dump")
        with tempfile.NamedTemporaryFile(dir=ROOT,prefix=".stage-",delete=False) as f:
            path=Path(f.name)
            try:
                subprocess.run(["docker","exec","sports-data-db","pg_dump","-Fc","-U","sports_owner","-d","sports_data"],stdout=f,check=True,timeout=900)
                f.flush();os.fsync(f.fileno())
                if path.stat().st_size<1024:raise ValueError("empty backup")
                with path.open("rb") as src:subprocess.run(["docker","exec","-i","sports-data-db","pg_restore","-l"],stdin=src,stdout=subprocess.DEVNULL,check=True,timeout=120)
                os.replace(path,dest)
            finally:
                if path.exists():path.unlink()
        for old in sorted(ROOT.glob("sports-data-*.dump"),reverse=True)[7:]:old.unlink()
        print("backup ok",dest.name,dest.stat().st_size,flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--scheduled",action="store_true");a=p.parse_args();run(a.scheduled)
