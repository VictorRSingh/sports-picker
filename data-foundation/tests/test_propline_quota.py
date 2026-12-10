import unittest
from unittest.mock import patch, MagicMock
from propline_sync import ledger,permitted,normalize,fetch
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

    def test_nba_bulk_odds_accepts_over_eight_mib(self):
        limit=32*1024*1024
        response=MagicMock()
        response.headers={}
        response.read.return_value=b"[]" + b" "*(9*1024*1024)
        with patch("propline_sync.save"), patch("propline_sync.urllib.request.urlopen") as url:
            url.return_value.__enter__.return_value=response
            q=ledger("2026-12-10")
            self.assertEqual(fetch("basketball_nba","odds?markets=player_points",q,"test","unused"),[])
            response.read.assert_called_once_with(limit+1)
            self.assertEqual(q["attempts"],1)
    def test_other_endpoints_retain_eight_mib_limit(self):
        for sport,kind in (("basketball_nba","lineups"),("football_nfl","odds?markets=player_pass_yds")):
            with self.subTest(sport=sport,kind=kind):
                response=MagicMock()
                response.headers={}
                response.read.return_value=b" "*(8*1024*1024+1)
                with patch("propline_sync.save"), patch("propline_sync.urllib.request.urlopen") as url:
                    url.return_value.__enter__.return_value=response
                    with self.assertRaisesRegex(ValueError,"limit 8 MiB"):
                        fetch(sport,kind,ledger("2026-12-10"),"test","unused")
                    response.read.assert_called_once_with(8*1024*1024+1)
    def test_nba_bulk_odds_remains_bounded(self):
        response=MagicMock()
        response.headers={}
        response.read.return_value=b" "*(32*1024*1024+1)
        with patch("propline_sync.save"), patch("propline_sync.urllib.request.urlopen") as url:
            url.return_value.__enter__.return_value=response
            with self.assertRaisesRegex(ValueError,"limit 32 MiB"):
                fetch("basketball_nba","odds?markets=player_points",ledger("2026-12-10"),"test","unused")
