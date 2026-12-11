import datetime,unittest
from odds_sync import normalize
from selection_ledger import selection,verify_quote
FETCH="2026-12-01T06:00:00+00:00"
NOW=datetime.datetime.fromisoformat("2026-12-01T06:01:00+00:00")
def raw():
    return [{"id":"123","sport_key":"basketball_nba","home_team":"A","away_team":"B","commence_time":"2026-12-02T00:00:00Z","live":False,"bookmakers":[{"key":"fanduel","markets":[{"key":"player_points","last_update":FETCH,"outcomes":[{"name":"Over","price":-110,"point":15.5,"description":"Player","player_id":"nba:1"},{"name":"Under","price":100,"point":15.5,"description":"Player","player_id":"nba:1"}]}]}]}]
class OddsSelectionTests(unittest.TestCase):
    def test_normalize_and_digest(self):
        a=normalize("basketball_nba",raw(),FETCH)
        self.assertEqual(len(a["rows"]),2)
        self.assertEqual(a["rows"][0]["american_price"],-110)
        self.assertEqual(verify_quote(a["rows"][0])["metric"],"pts")
    def test_no_guessed_identity(self):
        x=raw();del x[0]["bookmakers"][0]["markets"][0]["outcomes"][0]["player_id"]
        self.assertIsNone(normalize("basketball_nba",x,FETCH)["rows"][0]["player_id"])
    def test_reject_invalid_price(self):
        x=raw();x[0]["bookmakers"][0]["markets"][0]["outcomes"][0]["price"]=1
        self.assertEqual(normalize("basketball_nba",x,FETCH)["skipped"],1)
    def test_source_book_filter(self):
        x=raw();x[0]["bookmakers"][0]["key"]="prizepicks"
        self.assertFalse(normalize("basketball_nba",x,FETCH)["rows"])
    def test_quote_tamper(self):
        x=normalize("basketball_nba",raw(),FETCH)["rows"][0];x["line"]="20"
        with self.assertRaises(ValueError):verify_quote(x)
    def test_research_only(self):
        q=normalize("basketball_nba",raw(),FETCH)["rows"][0];s=selection(q,clock=NOW)
        self.assertEqual(s["wager_status"],"not_recorded");self.assertFalse(s["validation_eligible"])
        self.assertEqual(s["timing"],"pregame_by_provider_clock")
        self.assertEqual(s["outcome_reference"]["status"],"unresolved_game_log_reference")
    def test_after_start(self):
        q=normalize("basketball_nba",raw(),FETCH)["rows"][0]
        self.assertEqual(selection(q,clock=datetime.datetime.fromisoformat("2026-12-02T00:01:00Z"))["timing"],"live_or_after_start")
    def test_wrong_archive(self):
        q=normalize("basketball_nba",raw(),FETCH)["rows"][0]
        a={"kind":"matchup_snapshot","payload":{"bundle":{"report":{"league":"NBA","event_id":"999","players":[]}}}}
        with self.assertRaisesRegex(ValueError,"mismatch"):selection(q,a,clock=NOW)
