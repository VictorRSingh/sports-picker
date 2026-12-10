import datetime,json,tempfile,unittest
from pathlib import Path
from contextlib import ExitStack
from unittest.mock import patch
import daily,public_projection
class DailyPublicationTests(unittest.TestCase):
    def run_daily(self,*,nba_state="ok",postgres_fails=False,extra_only=False):
        with tempfile.TemporaryDirectory() as d,ExitStack() as s:
            root=Path(d)
            def base(*args):
                (root/"refresh-status.json").write_text(json.dumps({"nfl":{"status":"ok","checked_at":datetime.datetime.now(datetime.timezone.utc).isoformat()}}))
                return 0
            s.enter_context(patch.object(daily,"CACHE",root))
            s.enter_context(patch.object(daily.refresh,"main",side_effect=base))
            if extra_only:base()
            for mod,name,value in [(daily,"nfl_extra",{}),(daily.availability,"refresh_injuries",{}),(daily.pbp_refresh,"stage_refresh",{}),(daily.propline_sync,"run",{"status":"ok"}),(daily.propline_nba_sync,"active",True),(daily.propline_nba_sync,"run",{"status":nba_state}),(daily.research_readiness,"publish",{})]:
                s.enter_context(patch.object(mod,name,return_value=value))
            db=s.enter_context(patch.object(daily.postgres_import,"main",side_effect=RuntimeError("synthetic") if postgres_fails else None,return_value=None))
            pub=s.enter_context(patch.object(public_projection,"rebuild_and_publish",return_value={"status":"ok"}))
            rc=daily.main(extra_only=extra_only)
            return rc,json.loads((root/"daily-status.json").read_text()),pub.call_count
    def test_success_publishes_once(self):
        rc,st,calls=self.run_daily()
        self.assertEqual((rc,calls),(0,1));self.assertEqual(st["public_projection"]["status"],"ok")
    def test_failed_source_withholds(self):
        for args in ({"nba_state":"stale"},{"postgres_fails":True}):
            rc,st,calls=self.run_daily(**args)
            self.assertEqual((rc,calls),(1,0));self.assertIn("withheld",st["public_projection"]["error"])
    def test_extra_only_does_not_publish(self):
        rc,st,calls=self.run_daily(extra_only=True)
        self.assertEqual((rc,calls),(0,0));self.assertNotIn("public_projection",st)
