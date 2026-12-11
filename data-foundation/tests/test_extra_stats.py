import json,unittest
from extra_stats import metrics,TEAMS
class ExtraStatsTests(unittest.TestCase):
    def test_signed_and_missing(self):
        self.assertEqual(json.loads(metrics({"a":"-2","b":"","c":"0"},("a","b","c"))),{"a":-2,"b":None,"c":0})
    def test_nonfinite(self):
        with self.assertRaises(ValueError):metrics({"a":"inf"},("a",))
    def test_team_coverage(self):
        self.assertEqual(len(set(TEAMS)),32)
if __name__=="__main__":unittest.main()
