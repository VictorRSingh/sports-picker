import datetime,unittest
from unittest.mock import patch
from evidence_ledger import canonical,digest,quote_payload,capture,read,timestamp
NOW=datetime.datetime(2026,12,1,tzinfo=datetime.timezone.utc)
def archive():
    return {"record_id":"a"*64,"kind":"matchup_snapshot","payload":{"bundle":{"report":{"league":"NBA","event_id":"123","game_date":"2026-11-30","players":[{"provider_player_id":"nba:1","historical_player_id":"1","position":"SG","team":"A"}]}}}}
def quote(**kwargs):
    args=dict(archive=archive(),player_id="nba:1",metric="pts",operator="at_least",line="15",price="1.80",market_label="15+ points",clock=NOW)
    args.update(kwargs)
    return quote_payload(**args)
class EvidenceLedgerTests(unittest.TestCase):
    def test_canonical(self):
        self.assertEqual(digest({"b":2,"a":1}),digest({"a":1,"b":2}))
        self.assertNotEqual(digest({"a":1}),digest({"a":2}))
        with self.assertRaises(ValueError):canonical({"bad":float("nan")})
    def test_manual_quote(self):
        q=quote()
        self.assertEqual(q["decimal_price"],"1.8")
        self.assertEqual(q["threshold"],"15")
        self.assertIsNone(q["observed_at_user_supplied"])
        self.assertFalse(q["validation_eligible"])
        self.assertEqual(q["source"],"manual_user_entry")
    def test_market_validation(self):
        for values in ({"line":"15.5"},{"line":"-1"},{"price":"1"},{"price":"NaN"},{"operator":"over","line":"15.25"},{"metric":"unsupported"},{"player_id":"nba:999"},{"price":"2; drop table"},{"market_label":"line\n"}):
            with self.subTest(values=values):
                with self.assertRaises(ValueError):quote(**values)
        self.assertEqual(quote(operator="over",line="15.5")["threshold"],"15.5")
        self.assertEqual(quote(operator="under",line="15")["operator"],"under")
    def test_time(self):
        self.assertEqual(quote(observed_at="2026-11-30T18:00:00-05:00")["observed_at_user_supplied"],"2026-11-30T23:00:00+00:00")
        with self.assertRaises(ValueError):quote(observed_at="2026-12-02T00:00:00Z")
        with self.assertRaises(ValueError):timestamp("2026-11-30T18:00:00")
    @patch("evidence_ledger.query")
    def test_corrupt_record(self,q):
        q.return_value={"payload":"{}"}
        with self.assertRaisesRegex(ValueError,"digest mismatch"):read("a"*64)
    @patch("evidence_ledger.query")
    def test_invalid_id(self,q):
        with self.assertRaises(ValueError):read("';DROP")
        q.assert_not_called()
    @patch("evidence_ledger.save")
    @patch("evidence_ledger.report",return_value={"report":{}})
    @patch("evidence_ledger.catalog",side_effect=[[1],[2]])
    def test_changed_catalog(self,c,r,s):
        with self.assertRaises(ValueError):capture("NBA","123")
        s.assert_not_called()
    @patch("evidence_ledger.save",return_value={"record_id":"test"})
    @patch("evidence_ledger.report",return_value={"report":{}})
    @patch("evidence_ledger.catalog",return_value=[])
    def test_capture_not_eligible(self,c,r,s):
        capture("NBA","123")
        self.assertFalse(s.call_args.args[0]["validation_eligible"])
        self.assertTrue(r.call_args.kwargs["include_inputs"])
