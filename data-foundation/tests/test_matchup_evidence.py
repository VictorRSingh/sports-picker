import datetime,unittest
from unittest.mock import patch
from matchup_evidence import exact_crosswalk,parse_event,roster_report,snapshot,freshness
NOW=datetime.datetime(2026,12,1,tzinfo=datetime.timezone.utc)
def player(pid,team,role="starter",pos="WR"):
    return {"event_id":"123","player_id":pid,"team":team,"name":"Source Name","role":role,"status":"expected","metrics":{"game_date":"2026-11-30","position":pos}}
def feed(players,injuries=()):
    return {"players":players,"injuries":list(injuries),"source":{"fetched_at":"2026-11-30T20:00:00+00:00"},"injury_source":None}
def hist(pid,team,part="observed",date="2026-11-29",identity="source_id"):
    return {"player_id":pid,"team":team,"game_id":"g","game_date":date,"participation":part,"identity_status":identity,"workload":30,"metrics":{"pts":0,"receiving_yards":0}}
class MatchupTests(unittest.TestCase):
    def test_exact_mapping_ambiguity(self):
        self.assertEqual(exact_crosswalk([("espn:1","00-1"),("espn:1","00-1"),("espn:2","00-2"),("espn:2","00-3"),("espn:3","00-4"),("espn:4","00-4"),("bad","00-9")]),{"espn:1":"00-1"})
    def test_keep_bench_and_unknown(self):
        s=feed([player("espn:1","A","bench"),player("espn:2","A","inactive"),player("espn:3","B")])
        r=roster_report("NFL",s,{"espn:1":"00-1","espn:3":"00-3"},[hist("00-1","A")],NOW)
        self.assertEqual(len(r["players"]),3)
        self.assertEqual([p["research_state"] for p in r["players"]],["descriptive_only","unmapped_identity","no_eligible_history"])
        self.assertEqual(r["players"][0]["performance"]["receiving_yards"]["season"]["mean"],0)
        self.assertEqual(r["players"][0]["injury_interpretation"],"unknown_not_reported")
        self.assertEqual(r["coverage"]["B"]["state"],"partial_starters_only")
    def test_identity_and_team(self):
        s=feed([player("espn:1","A"),player("espn:2","B")])
        r=roster_report("NFL",s,{"espn:1":"00-1","espn:2":"00-2"},[hist("00-1","B"),hist("00-2","B",identity="name_conflict")],NOW)
        self.assertTrue(all(p["research_state"]=="no_eligible_history" for p in r["players"]))
    def test_duplicate_rejected(self):
        with self.assertRaises(ValueError):parse_event(feed([player("espn:1","A"),player("espn:1","B")]))
    def test_same_day_rejected(self):
        with self.assertRaises(ValueError):roster_report("NFL",feed([player("espn:1","A"),player("espn:2","B")]),{},[hist("00-1","A",date="2026-11-30")],NOW)
    def test_freshness(self):
        self.assertEqual(freshness(None,NOW)["state"],"unknown")
        self.assertEqual(freshness({"fetched_at":"2026-11-30T20:00:00Z"},NOW)["state"],"stale")
        self.assertEqual(freshness({"fetched_at":"2026-12-01T01:00:00Z"},NOW)["state"],"future_timestamp")
    def test_status_preserved(self):
        s=feed([player("espn:1","A"),player("espn:2","B")],[{"player_id":"espn:1","team":"A","status":"out","official_status":"Questionable"}])
        r=roster_report("NFL",s,{},[],NOW)
        self.assertEqual(r["players"][0]["injury_reports"],[{"normalized_status":"out","official_status":"Questionable"}])
    @patch("matchup_evidence.query")
    def test_invalid_event_no_query(self,q):
        with self.assertRaises(ValueError):snapshot("NFL","123';")
        q.assert_not_called()
