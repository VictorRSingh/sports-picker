import unittest
from unittest.mock import patch
from propline_sync import ledger,permitted,normalize
class QuotaTests(unittest.TestCase):
    def test_local_cap(self):
        q=ledger("2026-12-01")
        q["attempts"]=449
        self.assertTrue(permitted(q))
        q["attempts"]=450
        self.assertFalse(permitted(q))
    def test_provider_reserve(self):
        q=ledger("2026-12-01")
        q["provider_remaining"]=551
        self.assertTrue(permitted(q))
        q["provider_remaining"]=550
        self.assertFalse(permitted(q))
    def test_cooldown(self):
        q=ledger("2026-12-01");q["blocked_until"]=100
        with patch("propline_sync.time.time",return_value=99):
            self.assertFalse(permitted(q))
    def test_injury_missing_id(self):
        rows=normalize("hockey_nhl","injuries",{"sport":"hockey_nhl","count":1,"players":[{"player_name":"Example","status_code":"out"}]})
        self.assertIsNone(rows[0][1])
    def test_bad_count(self):
        with self.assertRaises(ValueError):
            normalize("basketball_nba","injuries",{"sport":"basketball_nba","count":1,"players":[]})
