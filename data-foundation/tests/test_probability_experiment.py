import unittest
from probability_experiment import distribution,retrospective
class ProbabilityTests(unittest.TestCase):
    def test_half_line(self):
        x=distribution([0,1,2,3,4,5,6,7,8,9],4.5)
        self.assertEqual(x["counts"],{"over":5,"equal":0,"under":5})
        self.assertEqual(x["experimental"],{"over":.5,"equal":0.,"under":.5})
    def test_integer_line(self):
        x=distribution([2]*10,2)
        self.assertAlmostEqual(sum(x["experimental"].values()),1)
        self.assertGreater(x["experimental"]["equal"],.8)
    def test_short_history(self):
        self.assertIsNone(distribution([1]*9,1.5))
    def test_invalid_values(self):
        for v in (True,None,1.2,float("nan")):
            with self.assertRaises(ValueError):distribution([v]*10,1.5)
    def test_no_same_date_leakage(self):
        rows=[{"season":2027,"game_date":f"2026-11-{i+1:02d}","game_id":str(i),"player_id":"1","team":"A","participation":"observed","identity_status":"resolved","metrics":{"pts":i}} for i in range(11)]
        r=retrospective(rows,"pts",None,"2026-11-01")
        self.assertEqual(r["experimental"]["n"],1)
        self.assertEqual(r["excluded"]["insufficient_history"],10)
