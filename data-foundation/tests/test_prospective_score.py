import unittest,copy,tempfile
from pathlib import Path
from prospective_capture import PROTOCOL,persist
from prospective_score import evaluate,load_snapshot

class ScoreTests(unittest.TestCase):
    def setUp(self):
        self.key=["NBA","123","nba:1","pts","10.5"]
        self.s={"protocol":PROTOCOL,"captured_at":"2026-12-01T12:00:00Z","records":[{"key":self.key,"estimate":{"baseline":{"over":.5},"experimental":{"over":.75}}}]}
        self.o={"key":self.key,"final":True,"participation":"observed","value":12,"actual_start":"2026-12-01T15:00:00Z","observed_at":"2026-12-01T18:00:00Z","source_reference":"fixture"}
    def test_score_and_deduplicate(self):
        later=copy.deepcopy(self.s);later["captured_at"]="2026-12-01T13:00:00Z"
        r=evaluate([later,self.s],[self.o])
        self.assertEqual(r["cohort_size"],1);self.assertEqual(r["metrics"][0]["candidate"]["brier"],.0625)
        self.assertFalse(r["validation_eligible"])
    def test_unresolved(self):
        for field,value,state in [("final",False,"final_unverified"),("participation","unknown","participation_unverified"),("value",None,"statistic_unavailable"),("actual_start","2026-12-01T11:00:00Z","timing_conflict")]:
            o={**self.o,field:value};r=evaluate([self.s],[o]);self.assertEqual(r["states"],{state:1});self.assertFalse(r["metrics"])
        self.assertEqual(evaluate([self.s],[])["states"],{"missing_outcome":1})
        self.assertEqual(evaluate([self.s],[self.o,self.o])["states"],{"ambiguous_outcome":1})
    def test_digest(self):
        with tempfile.TemporaryDirectory() as d:
            p=persist(self.s,Path(d)/"archive");self.assertEqual(load_snapshot(p),self.s)
            p.write_text("{}")
            with self.assertRaises(ValueError):load_snapshot(p)
