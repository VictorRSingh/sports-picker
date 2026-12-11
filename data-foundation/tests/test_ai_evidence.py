import unittest
from ai_evidence import build_payload,verify_result
E={"league":"NBA","game_date":"2026-12-01"}
P={"historical_player_id":"1","history_as_of_exclusive":"2026-12-01","performance":{"pts":{"season":{"n":3,"mean":0},"last_five_appearances":{"n":0,"mean":None}}}}
class AITests(unittest.TestCase):
    def test_zero_and_missing(self):
        d=build_payload(E,P)
        self.assertIn("mean 0.00",d["verified_evidence"]["pts_season"])
        self.assertNotIn("pts_last_five_appearances",d["verified_evidence"])
        self.assertNotIn("price",str(d))
    def test_cutoff(self):
        with self.assertRaises(ValueError):build_payload(E,{**P,"history_as_of_exclusive":"2026-12-02"})
    def test_no_identity(self):
        with self.assertRaises(ValueError):build_payload(E,{**P,"historical_player_id":None})
    def test_authoritative_output(self):
        d=build_payload(E,P)
        s="Evidence: "+"; ".join(d["verified_evidence"].values())+"\nUncertainty: "+"; ".join(d["unknowns"])+"\nInterpretation: "+"; ".join(d["approved_notes"])
        r={"api_version":"1","role":"sports-analyst","result":{"analysis":s,"evidence_ids":list(d["verified_evidence"])},"draft_status":"review_required","draft":"unreviewed text"}
        v=verify_result(r,d,"draft")
        self.assertFalse(v["draft_published"]);self.assertNotIn("draft",v)
        with self.assertRaises(ValueError):verify_result({**r,"result":{**r["result"],"analysis":"invented"}},d,"draft")

class TrendEvidenceTests(unittest.TestCase):
    def test_valid_window_comparison(self):
        p={**P,"performance":{"pts":{"season":{"n":15,"mean":10},"last_five_appearances":{"n":5,"mean":11},"preceding_ten_appearances":{"n":10,"mean":9}}}}
        self.assertIn("Recent points mean is 2.00 higher than prior window.",build_payload(E,p)["approved_notes"])
    def test_small_sample_no_comparison(self):
        p={**P,"performance":{"pts":{"season":{"n":4,"mean":10},"last_five_appearances":{"n":2,"mean":11},"preceding_ten_appearances":{"n":2,"mean":9}}}}
        self.assertEqual(len(build_payload(E,p)["approved_notes"]),1)
