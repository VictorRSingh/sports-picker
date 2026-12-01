import unittest
from odds_sync import normalize
from unified_prices import join_context
from selection_outcomes import resolve
from test_odds_selection import raw,FETCH
class UnifiedTests(unittest.TestCase):
    def test_exact_history_without_roster(self):
        f={"sport":"basketball_nba",**normalize("basketball_nba",raw(),FETCH)}
        def reader(league,season,date,mapped,query):
            self.assertEqual(date,"2026-12-01")
            return [{"player_id":"1","game_date":"2026-11-29","game_id":"g","team":"A","participation":"observed","identity_status":"both","metrics":{"pts":12}}]
        e=join_context(f,[],{"nba:1":"1"},reader)[0]
        self.assertEqual(e["roster_state"],"roster_unavailable")
        self.assertEqual(e["players"][0]["performance"]["pts"]["season"]["mean"],12)
        self.assertEqual(e["players"][0]["roster_state"],"not_verified")
        self.assertEqual(e["players"][0]["recent_observations"],[{"date":"2026-11-29","team":"A","metrics":{"pts":12}}])
    def test_no_archive(self):
        s={"kind":"research_selection","record_id":"x","payload":{"quote":{},"archive_id":None}}
        self.assertEqual(resolve(s)["state"],"archive_required")
    def test_reference_not_settlement(self):
        s={"kind":"research_selection","record_id":"x","payload":{"quote":{"event_id":"123","sport":"basketball_nba","player_id":"nba:1","metric":"pts","line":"10","side":"over"},"archive_id":"a"}}
        p={"kind":"matchup_snapshot","payload":{"bundle":{"report":{"event_id":"123","league":"NBA","players":[{"provider_player_id":"nba:1","historical_player_id":"1","team":"A"}]}}}}
        row={"player_id":"1","team":"A","participation":"observed","identity_status":"both","metrics":{"pts":10}}
        r=resolve(s,lambda _:p,lambda _:("g",[row],"observed"))
        self.assertEqual(r["state"],"equal");self.assertEqual(r["reference"]["game_id"],"g");self.assertEqual(r["bookmaker_settlement"],"unverified")
