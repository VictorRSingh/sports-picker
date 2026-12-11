import unittest
from selection_review import record_ids,review
from odds_sync import normalize
from selection_ledger import selection
from test_odds_selection import raw,FETCH,NOW
class ReviewTests(unittest.TestCase):
    def test_limit(self):
        for n in (0,501,True,"1"):
            with self.assertRaises(ValueError):record_ids(n,lambda _:[])
    def test_empty_review(self):
        self.assertEqual(review(ids=lambda _:[],source_catalog=lambda:[])["records"],[])
    def test_missing_archive_not_settlement(self):
        rid="a"*64
        q=normalize("basketball_nba",raw(),FETCH)["rows"][0]
        r={"kind":"research_selection","record_id":rid,"recorded_at":FETCH,"payload":selection(q,clock=NOW)}
        result=review(ids=lambda _:[rid],loader=lambda _:r,source_catalog=lambda:[])["records"][0]
        self.assertEqual(result["outcome"]["state"],"archive_required")
        self.assertEqual(result["outcome"]["bookmaker_settlement"],"unverified")
        self.assertFalse(result["validation_eligible"])
