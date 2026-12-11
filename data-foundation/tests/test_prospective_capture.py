import datetime,tempfile,unittest
from pathlib import Path
from prospective_capture import freeze,persist
from odds_sync import normalize
from test_odds_selection import raw,FETCH,NOW
from probability_experiment import distribution

class CaptureTests(unittest.TestCase):
    def fixture(self):
        feed=normalize("basketball_nba",raw(),FETCH)
        q=feed["rows"][0]
        row={"league":"NBA","event_id":q["event_id"],"player_id":q["player_id"],"metric":q["metric"],"line":q["line"],"quote_ids":[q["quote_id"]],"estimate":distribution(list(range(10)),float(q["line"])),"roster_state":"unknown"}
        return {"estimates":[row],"projection_sha256":{},"excluded":{}},{"feeds":[feed]}
    def test_capture_and_late_exclusion(self):
        r,o=self.fixture()
        p=freeze(r,o,[],NOW)
        self.assertEqual(len(p["records"]),1)
        self.assertFalse(p["protocol"]["prediction_display_allowed"])
        self.assertFalse(p["records"][0]["independent_start_verified"])
        self.assertEqual(len(freeze(r,o,[],NOW+datetime.timedelta(days=1))["records"]),0)
    def test_identity_mismatch(self):
        r,o=self.fixture();r["estimates"][0]["event_id"]="999"
        with self.assertRaises(ValueError):freeze(r,o,[],NOW)
    def test_archive_idempotence(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d)/"archive"
            p={"test":1}
            a=persist(p,root);self.assertEqual(a,persist(p,root))
            self.assertEqual(a.stat().st_mode&0o077,0)
            a.write_text("corrupt")
            with self.assertRaises(ValueError):persist(p,root)
