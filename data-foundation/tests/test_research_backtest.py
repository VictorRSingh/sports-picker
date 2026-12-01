import unittest
from research_backtest import smooth,predictions,partition,events,calibrator,scores,evaluate
SPLIT=("2026-01-06","2026-01-08","2026-01-11")
def row(day,v=20,team="A",part="observed",opportunity=3,game=None,status="both"):
    return {"game_date":f"2026-01-{day:02d}","game_id":game or str(day),"player_id":"1","team":team,"participation":part,"identity_status":status,"metrics":{"pts":v,"targets":opportunity}}
class BacktestTests(unittest.TestCase):
    def test_smoothing(self):
        self.assertAlmostEqual(smooth([1]*5),6/7)
        self.assertEqual(smooth([]),.5)
    def test_partitions(self):
        self.assertEqual([partition(f"2026-01-{i:02d}",SPLIT) for i in (5,6,8,11)],["warmup","calibration","holdout","outside"])
    def test_same_day_not_used(self):
        rows=[row(i) for i in range(1,6)]+[row(6,0,game="a"),row(6,20,game="b"),row(7)]
        e,_=events(rows,"pts",15,None,SPLIT)
        self.assertEqual(e[0]["predictions"],e[1]["predictions"])
        self.assertNotEqual(e[1]["predictions"],e[2]["predictions"])
    def test_target_value_cannot_change_prediction(self):
        base=[row(i) for i in range(1,6)]
        a,_=events(base+[row(6,0)],"pts",15,None,SPLIT)
        b,_=events(base+[row(6,999)],"pts",15,None,SPLIT)
        self.assertEqual(a[0]["predictions"],b[0]["predictions"])
        self.assertNotEqual(a[0]["outcome"],b[0]["outcome"])
    def test_exclusions(self):
        e,c=events([row(i) for i in range(1,5)]+[row(5,part="unknown"),row(6,status="name_conflict"),row(7)],"pts",15,None,SPLIT)
        self.assertFalse(e);self.assertEqual(c["calibration_insufficient_history"],1)
        self.assertEqual(c["excluded_participation"],1);self.assertEqual(c["excluded_identity"],1)
    def test_team_change(self):
        e,c=events([row(i) for i in range(1,6)]+[row(6,team="B")],"pts",15,None,SPLIT)
        self.assertFalse(e);self.assertEqual(c["calibration_insufficient_history"],1)
    def test_prior_opportunity(self):
        e,c=events([row(i,opportunity=0) for i in range(1,6)]+[row(6,opportunity=20)],"pts",15,"targets",SPLIT)
        self.assertFalse(e);self.assertEqual(c["calibration_insufficient_prior_opportunities"],1)
    def test_scores(self):
        s=scores([(.5,0),(.5,1)])
        self.assertAlmostEqual(s["brier"],.25);self.assertEqual(s["ece"],0)
        self.assertIsNone(scores([])["brier"])
    def test_holdout_does_not_fit_calibration(self):
        past=[row(i,20 if i%2 else 0) for i in range(1,8)]
        a=evaluate(past+[row(8,20),row(9,20)],"pts",15,None,SPLIT)
        b=evaluate(past+[row(8,0),row(9,0)],"pts",15,None,SPLIT)
        for m in a["models"]:
            self.assertEqual(a["models"][m]["calibration_map"],b["models"][m]["calibration_map"])
        self.assertEqual(a["holdout_n"],2)
