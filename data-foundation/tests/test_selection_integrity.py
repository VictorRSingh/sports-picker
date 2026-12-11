import hashlib,unittest
from odds_sync import normalize,canonical
from selection_ledger import verify_quote,selection
from test_odds_selection import raw,FETCH,NOW
def quote(**changes):
    q=normalize("basketball_nba",raw(),FETCH)["rows"][0]
    q.pop("quote_id");q.update(changes)
    return {"quote_id":hashlib.sha256(canonical(q)).hexdigest(),**q}
class IntegrityTests(unittest.TestCase):
    def test_digest_not_sufficient(self):
        for c in ({"metric":"reb"},{"player_id":"espn:1"},{"line":"15.25"},{"american_price":True},{"source_updated_at":"2026-12-02T00:00:00Z"},{"settlement":"won"},{"live":0}):
            with self.subTest(change=c),self.assertRaises(ValueError):verify_quote(quote(**c))
    def test_unmapped_selection(self):
        with self.assertRaisesRegex(ValueError,"identity"):selection(quote(player_id=None),clock=NOW)
    def test_archive_date(self):
        a={"kind":"matchup_snapshot","record_id":"a"*64,"payload":{"bundle":{"report":{"league":"NBA","event_id":"123","game_date":"2026-11-30","players":[{"provider_player_id":"nba:1"}]}}}}
        with self.assertRaisesRegex(ValueError,"date"):selection(quote(),a,clock=NOW)
        a["payload"]["bundle"]["report"]["game_date"]="2026-12-01"
        self.assertEqual(selection(quote(),a,clock=NOW)["archive_id"],"a"*64)
