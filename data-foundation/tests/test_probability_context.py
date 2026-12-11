import unittest
from probability_context import estimate,retrospective

def row(i,value,workload=30,opponent="B"):
    return {"season":2027,"game_date":f"2026-11-{i+1:02d}","game_id":str(i),"player_id":"1","team":"A","opponent":opponent,"participation":"observed","identity_status":"resolved","workload":workload,"metrics":{"pts":value}}
class ContextTests(unittest.TestCase):
    def test_no_context_fallback(self):
        d=estimate([row(i,i,workload=None) for i in range(10)],"pts",4.5,"C",None)
        self.assertEqual(d["combined"],d["blend"])
    def test_integer_equality_and_normalization(self):
        d=estimate([row(i,5) for i in range(10)],"pts",5,"B",None)
        self.assertAlmostEqual(sum(d["combined"].values()),1)
        self.assertGreater(d["combined"]["equal"],0.8)
    def test_prior_only(self):
        rows=[row(i,i) for i in range(11)]
        d=retrospective(rows,"pts",None,"2026-11-01")
        self.assertEqual(d["scores"]["combined"]["n"],1)
        rows[-1]["workload"]=999
        self.assertEqual(d,retrospective(rows,"pts",None,"2026-11-01"))
    def test_insufficient_history(self):
        self.assertIsNone(estimate([row(i,1) for i in range(9)],"pts",1.5,"B",None))
