import unittest
from unittest.mock import patch
from outcome_ledger import event_keys,load_event,reconcile,compare,capture_outcome
def parent(league="NBA"):
    return {"kind":"matchup_snapshot","payload":{"bundle":{"report":{"league":league,"game_date":"2026-11-29","teams":["A","B"],"players":[{"provider_player_id":"nba:1","historical_player_id":"1","team":"A","position":"WR"},{"provider_player_id":"nba:2","historical_player_id":"2","team":"B","position":"WR"}]},"source_snapshot":{"players":[{"metrics":{"source_game_id":"0022600302"}}]}}}}
def row(pid="1",team="A",part="observed",status="both",value=0):
    return {"player_id":pid,"team":team,"opponent":"B" if team=="A" else "A","participation":part,"identity_status":status,"metrics":{"pts":value,"receiving_yards":value}}
def quote(operator="over",scope="full_game"):
    return {"kind":"manual_quote","payload":{"archive_id":"a"*64,"market_scope":scope,"provider_player_id":"nba:1","historical_player_id":"1","team":"A","metric":"pts","threshold":"10","operator":operator}}
def outcome(value=10):
    return {"kind":"outcome_snapshot","payload":{"archive_id":"a"*64,"players":reconcile(parent(),[row(value=value)])}}
class OutcomeTests(unittest.TestCase):
    def test_normalize_nba_game_id(self):
        self.assertEqual(event_keys(parent())[3],"22600302")
    def test_missing_not_zero(self):
        r=reconcile(parent(),[row()])
        self.assertEqual(r[0]["metrics"]["pts"],0)
        self.assertEqual(r[1]["state"],"missing_boxscore_row")
        self.assertEqual(r[1]["metrics"],{})
    def test_nonparticipant_and_conflict(self):
        r=reconcile(parent(),[row(part="zero_minutes"),row("2","B",status="name_conflict")])
        self.assertEqual([p["state"] for p in r],["participation_not_verified","identity_uncertain"])
    def test_ambiguous(self):
        self.assertEqual(reconcile(parent(),[row(),row()])[0]["state"],"ambiguous_boxscore_row")
    def test_equality_not_settlement(self):
        self.assertEqual(compare(quote(),outcome())["state"],"equal")
        self.assertEqual(compare(quote("at_least"),outcome())["state"],"threshold_met")
        self.assertEqual(compare(quote("under"),outcome(11))["state"],"threshold_not_met")
        self.assertEqual(compare(quote(),outcome())["bookmaker_settlement"],"unverified")
        self.assertEqual(compare(quote(scope="unspecified"),outcome())["state"],"scope_unverified")
    def test_archive_mismatch(self):
        q=quote();q["payload"]["archive_id"]="b"*64
        with self.assertRaises(ValueError):compare(q,outcome())
    @patch("outcome_ledger.query",return_value=[{"game_id":"g","home":"A","away":"B","home_score":None,"away_score":None}])
    def test_nfl_final_required(self,q):
        self.assertEqual(load_event(parent("NFL"))[2],"final_score_unavailable")
    @patch("outcome_ledger.query",return_value=[row()])
    def test_wrong_team_pair(self,q):
        with self.assertRaises(ValueError):load_event(parent())
    @patch("outcome_ledger.save")
    @patch("outcome_ledger.catalog",return_value=[])
    @patch("outcome_ledger.load_event",return_value=(None,[],"boxscore_unavailable"))
    @patch("outcome_ledger.read",return_value=parent())
    def test_no_invented_outcome(self,r,l,c,s):
        self.assertFalse(capture_outcome("a"*64)["saved"])
        s.assert_not_called()
