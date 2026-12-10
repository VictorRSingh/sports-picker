import importlib.util, pathlib, unittest
spec=importlib.util.spec_from_file_location("history",pathlib.Path(__file__).with_name("v3-teammate-history.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def row(pid,g,participation="observed",workload=30,pts=25,team="LAL",day="2026-11-12",identity="verified",opponent="UTA"):
    return {"player_id":pid,"game_id":g,"game_date":day,"team":team,"opponent":opponent,"identity_status":identity,"participation":participation,"workload":workload,"metrics":{"pts":pts}}
def compare(rows):
    return m.split(rows,"nba:7","nba:8","LAL","2026-12-10","pts",20.5,"over")
class Tests(unittest.TestCase):
    def test_explicit_zero_missing_and_played_distinct(self):
        r=compare([row("7","1"),row("8","1"),row("7","2"),row("8","2","zero_minutes",0),row("7","3")])
        self.assertEqual([r[k]["games"] for k in ("both_observed","teammate_zero_minutes","unknown")],[1,1,1])
        self.assertFalse(r["sampleGatePassed"])
    def test_wrong_team_duplicate_identity_or_unknown_not_absence(self):
        r=compare([row("7","1"),row("8","1","zero_minutes",0,team="BOS"),row("7","2"),row("8","2","zero_minutes",0),row("8","2","zero_minutes",0),row("7","3"),row("8","3","zero_minutes",0,identity="unresolved")])
        self.assertEqual(r["unknown"]["games"],3)
        self.assertEqual(r["teammate_zero_minutes"]["games"],0)
    def test_future_rejected(self):
        with self.assertRaises(ValueError):compare([row("7","1",day="2026-12-10")])
    def test_threshold_counts_and_sample_gate(self):
        rows=[]
        for i in range(20):
            rows.extend([row("7",str(i),pts=25 if i<10 else 15),row("8",str(i),"observed" if i<10 else "zero_minutes",30 if i<10 else 0)])
        r=compare(rows)
        self.assertTrue(r["sampleGatePassed"])
        self.assertEqual(r["both_observed"]["historicalFraction"],1)
        self.assertEqual(r["teammate_zero_minutes"]["historicalFraction"],0)
    def test_unknown_reasons_are_explicit(self):
        rows=[row("7","1"),row("7","2"),row("8","2","zero_minutes",0),row("8","2","zero_minutes",0),row("7","3"),row("8","3","zero_minutes",0,identity="unresolved")]
        r=compare(rows)
        self.assertEqual(r["unknownReasons"],{"missing same-team game row":1,"duplicate teammate game rows":1,"unverified participation or workload":1})
        self.assertEqual(r["teammate_zero_minutes"]["games"],0)
    def test_prior_season_same_team_only(self):
        rows=[row("7","1",day="2026-03-01"),row("8","1","zero_minutes",0,day="2026-03-01"),row("7","2",day="2026-03-02"),row("8","2","zero_minutes",0,team="BOS",day="2026-03-02")]
        r=compare(rows)
        self.assertEqual(r["teammate_zero_minutes"]["games"],1)
        self.assertEqual(r["unknown"]["games"],1)
    def test_duplicate_across_seasons_never_counts_as_two_games(self):
        rows=[row("7","1"),row("8","1"),row("7","1",day="2026-03-01"),row("8","1",day="2026-03-01")]
        r=compare(rows)
        self.assertEqual(r["both_observed"]["games"],0)
if __name__=="__main__":unittest.main()
