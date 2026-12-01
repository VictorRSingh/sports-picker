import unittest
from unittest.mock import Mock,patch
from prospective_pipeline import pipeline
from prospective_nba import observations
from prospective_calibration import evaluate

class PackageTests(unittest.TestCase):
    def test_refresh_fail_closed(self):
        fetch=Mock(side_effect=RuntimeError("quota guard"));rebuild=Mock();capture=Mock()
        with self.assertRaises(RuntimeError):pipeline(True,True,fetch,rebuild,capture)
        rebuild.assert_not_called();capture.assert_not_called()
    def test_nba_identity_and_final(self):
        team={"teamCity":"Toronto","teamName":"Raptors","teamTricode":"TOR","players":[{"personId":1,"played":"1","statistics":{"points":12}}]}
        away={"teamCity":"Boston","teamName":"Celtics","teamTricode":"BOS","players":[]}
        box={"game":{"gameId":"0022600123","gameStatus":3,"gameTimeUTC":"2026-12-01T15:00:00Z","homeTeam":team,"awayTeam":away}}
        pbp={"game":{"gameId":"0022600123","actions":[{"period":1,"actionType":"period","subType":"start","timeActual":"2026-12-01T15:05:00Z"}]}}
        r={"key":["NBA","123","nba:1","pts","10.5"],"identity":{"historical_player_id":"1","team":"TOR"},"quotes":[{"home_team":"Toronto Raptors","away_team":"Boston Celtics","commence_time":"2026-12-01T15:00:00Z"}]}
        s={"records":[r]};t="2026-12-01T18:00:00Z"
        self.assertEqual(observations(s,box,pbp,t)[0]["value"],12)
        r["identity"]["historical_player_id"]="2";self.assertEqual(observations(s,box,pbp,t),[])
        box["game"]["gameStatus"]=2;self.assertEqual(observations(s,box,pbp,t),[])
    def test_calibration_holdout(self):
        rows=[]
        for i in range(200):
            day="01" if i<100 else "03"
            rows.append({"key":["NBA",str(i),"nba:1","pts","10.5"],"captured_at":f"2026-12-{day}T12:00:00Z","actual_start":f"2026-12-{day}T15:00:00Z","observed_at":f"2026-12-{day}T18:00:00Z","outcome":i%2,"predictions":{"baseline":.5,"candidate":.8}})
        r=evaluate(rows,"2026-12-02T00:00:00Z")
        self.assertEqual(r["tasks"][0]["status"],"shadow_evaluated");self.assertFalse(r["prediction_display_allowed"])
        self.assertEqual(evaluate(rows[:100],"2026-12-02T00:00:00Z")["tasks"][0]["status"],"insufficient_samples")
