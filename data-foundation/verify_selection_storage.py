"""Disposable, network-isolated PostgreSQL integration test. Never uses production DB."""
import datetime,json,os,secrets,subprocess,time,uuid
from pathlib import Path
from evidence_ledger import save,read
from odds_sync import normalize
from selection_ledger import selection
from selection_review import review_one

def main():
    name="sports-selection-test-"+uuid.uuid4().hex[:10]
    env={**os.environ,"POSTGRES_PASSWORD":secrets.token_urlsafe(32)}
    run=lambda args,**kw:subprocess.run(args,check=True,capture_output=True,text=True,timeout=90,**kw)
    def psql(sql):
        return run(["docker","exec","-i",name,"psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","postgres"],input=sql).stdout
    def query(sql):return json.loads(psql("BEGIN READ ONLY; "+sql+"; COMMIT;"))
    def executor(sql):return json.loads(psql(sql))
    try:
        run(["docker","run","-d","--rm","--name",name,"--network","none","--memory","256m","--cpus","0.5","--pids-limit","100","--tmpfs","/var/lib/postgresql/data:rw,size=128m","-e","POSTGRES_PASSWORD","postgres:17-alpine"],env=env)
        for _ in range(30):
            if subprocess.run(["docker","exec",name,"pg_isready","-U","postgres"],capture_output=True,timeout=5).returncode==0:
                try:
                    if psql("SELECT 1;").strip()=="1":break
                except subprocess.CalledProcessError:pass
            time.sleep(1)
        else:raise RuntimeError("isolated postgres not ready")
        root=Path(__file__).resolve().parent
        for f in ("evidence_ledger.sql","selection_ledger.sql","outcome_ledger.sql"):
            psql((root/f).read_text())
        fixture=[{"id":"1","sport_key":"basketball_nba","home_team":"Synthetic Home","away_team":"Synthetic Away","commence_time":"2026-12-02T00:00:00Z","live":False,"bookmakers":[{"key":"fanduel","markets":[{"key":"player_points","last_update":"2026-12-01T06:00:00Z","outcomes":[{"name":"Over","price":-110,"point":15.5,"description":"Synthetic Player","player_id":"nba:1"}]}]}]}]
        q=normalize("basketball_nba",fixture,"2026-12-01T06:00:00Z")["rows"][0]
        payload=selection(q,clock=datetime.datetime.fromisoformat("2026-12-01T06:01:00+00:00"))
        first=save(payload,executor=executor);second=save(payload,executor=executor)
        assert first["record_id"]==second["record_id"]
        rid=first["record_id"];loader=lambda x:read(x,reader=query)
        assert loader(rid)["payload"]==payload
        assert review_one(rid,loader=loader)["outcome"]["state"]=="archive_required"
        assert query("SELECT count(*) FROM sports_evidence.records")==1
        psql("UPDATE sports_evidence.records SET payload=replace(payload,'Synthetic Player','Changed Player');")
        try:loader(rid)
        except ValueError as e:assert "digest mismatch" in str(e)
        else:raise AssertionError("tamper not detected")
        print("Isolated PostgreSQL: schema migration compatibility, write/read, identical-payload idempotency, review, and tamper detection PASS",flush=True)
    finally:
        subprocess.run(["docker","rm","-f",name],capture_output=True,timeout=30)
if __name__=="__main__":main()
