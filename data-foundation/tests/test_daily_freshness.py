"""Offline regression tests for freshness and scheduled availability refresh."""
import datetime,json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
import daily,luma_sync,propline_sync as pl

class FreshnessTests(unittest.TestCase):
    def test_old_nba_snapshot(self):
        self.assertEqual(luma_sync.current_freshness({"last":"2026-11-29"},datetime.date(2026,12,6)),{"age_days":7,"max_age_days":2,"status":"stale"})
    def test_recent_and_future_nba(self):
        today=datetime.date(2026,12,6)
        self.assertEqual(luma_sync.current_freshness({"last":"2026-12-04"},today)["status"],"recent_unconfirmed")
        self.assertEqual(luma_sync.current_freshness({"last":"2026-12-07"},today)["status"],"future_timestamp")
    def test_previous_day_success_is_not_current(self):
        self.assertFalse(pl.feed_is_current({"status":"ok","day":"2026-12-01"},"2026-12-06"))
        self.assertFalse(pl.feed_is_current({"status":"failed","day":"2026-12-06"},"2026-12-06"))
    def test_failed_only_refreshes_old_feeds_and_skips_current(self):
        day="2026-12-06"
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);key=root/"key";key.write_text("synthetic-test-key");key.chmod(0o600)
            required=[*pl.FEEDS,("basketball_nba","players/ids")]
            old={s+"/"+k:{"status":"ok","day":"2026-12-01"} for s,k in required}
            old["basketball_nba/injuries"]["day"]=day
            pl.save(root/"propline-status.json",old)
            with patch.object(pl,"CACHE",root),patch.object(pl,"KEY",key),patch.object(pl,"now",return_value=datetime.datetime(2026,12,6,tzinfo=datetime.timezone.utc)),patch.object(pl,"fetch",return_value={"count":0,"players":[]}) as fetch,patch.object(pl,"publish",return_value={"records":0,"source_count":0}),patch.object(pl.time,"sleep"):
                result=pl.run(failed_only=True)
            self.assertEqual(fetch.call_count,7)
            self.assertEqual(result["status"],"ok")
    def test_cooldown_survives_day_rollover_and_reports_stale(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);key=root/"key";key.write_text("synthetic-test-key");key.chmod(0o600)
            q=pl.ledger("2026-12-05");q["blocked_until"]=200
            pl.save(root/"propline-quota.json",q)
            with patch.object(pl,"CACHE",root),patch.object(pl,"KEY",key),patch.object(pl,"now",return_value=datetime.datetime(2026,12,6,tzinfo=datetime.timezone.utc)),patch.object(pl.time,"time",return_value=100),patch.object(pl,"fetch") as fetch:
                result=pl.run(failed_only=True)
            fetch.assert_not_called()
            self.assertEqual(result["status"],"stale")
            self.assertEqual(result["current_feeds"],0)
    def test_daily_calls_availability_and_flags_stale_nba(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)
            def base(*args):
                (root/"refresh-status.json").write_text(json.dumps({"nfl":{"status":"ok","checked_at":datetime.datetime.now(datetime.timezone.utc).isoformat()}}))
                return 0
            with patch.object(daily,"CACHE",root),patch.object(daily.propline_nba_sync,"active",return_value=False),patch.object(daily.refresh,"main",side_effect=base),patch.object(daily,"nfl_extra",return_value={}),patch.object(daily.availability,"refresh_injuries",return_value={}),patch.object(daily.pbp_refresh,"stage_refresh",return_value={}),patch.object(daily.postgres_import,"main",return_value=None),patch.object(daily.propline_sync,"run",return_value={"status":"ok"}) as prop,patch.object(daily.luma_sync,"run",return_value={"2027":{"status":"stale"}}),patch.object(daily.research_readiness,"publish",return_value={}):
                result=daily.main()
            prop.assert_called_once_with(failed_only=True)
            status=json.loads((root/"daily-status.json").read_text())
            self.assertEqual(status["nba_luma"]["status"],"stale")
            self.assertEqual(status["propline"]["status"],"ok")
            self.assertEqual(status["public_projection"]["status"],"failed")
            self.assertIn("nba_luma",status["public_projection"]["error"])
            self.assertEqual(result,1)
if __name__=="__main__":unittest.main()
