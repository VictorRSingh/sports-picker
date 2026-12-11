"""Fetch published season-level datasets to a private caller-owned directory.
No retries, no database writes, no V2 modification. Stop on any HTTP error.
"""
import argparse, datetime, hashlib, json, os, pathlib, urllib.request
BASE="https://basketball-data.billmill.org/nba/stats"
DATASETS=("player_game_status","games","team_seasons")
MAX=64*1024**2
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
def main():
    p=argparse.ArgumentParser()
    p.add_argument("root",type=pathlib.Path)
    a=p.parse_args()
    root=a.root
    if not root.is_dir() or root.is_symlink() or root.stat().st_uid!=os.getuid() or root.stat().st_mode&0o077 or any(root.iterdir()):
        raise ValueError("empty caller-owned private directory required")
    from pyarrow import parquet
    opener=urllib.request.build_opener(NoRedirect())
    manifest={"source":"llimllib/nba_data published object storage","fetchedAt":datetime.datetime.now(datetime.timezone.utc).isoformat(),"files":[]}
    for season in (2026,2027):
        for dataset in DATASETS:
            url=f"{BASE}/{dataset}/season={season}/data.parquet"
            dest=root/f"{dataset}-{season}.parquet"
            req=urllib.request.Request(url,headers={"User-Agent":"SportsPicker-Research/1.0"})
            with opener.open(req,timeout=30) as r:
                raw=r.read(MAX+1)
            if len(raw)>MAX or len(raw)<8 or raw[:4]!=b"PAR1" or raw[-4:]!=b"PAR1":
                raise ValueError("invalid or oversized parquet")
            with dest.open("xb") as f:f.write(raw)
            info=parquet.ParquetFile(dest)
            if info.metadata.num_rows>100000:raise ValueError("unexpected row count")
            rec={"dataset":dataset,"season":season,"url":url,"file":dest.name,"bytes":len(raw),"rows":info.metadata.num_rows,"sha256":hashlib.sha256(raw).hexdigest(),"columns":info.schema_arrow.names}
            manifest["files"].append(rec);print(json.dumps(rec),flush=True)
    with (root/"manifest.json").open("x") as f:json.dump(manifest,f,indent=2)
    print("Private source files retained; no import or production publication.")
if __name__=="__main__":main()
