import unittest
from unittest.mock import patch
from research_stats import summarize,player_history
class ResearchStatsTests(unittest.TestCase):
    def test_exclusions(self):
        rows=[{"participation":"observed","metrics":{"pts":0}},{"participation":"observed","metrics":{"pts":10}},{"participation":"zero_minutes","metrics":{"pts":0}},{"participation":"unknown","metrics":{"pts":0}},{"participation":"observed","metrics":{}}]
        x=summarize(rows,"pts")
        self.assertEqual(x["observations"],2);self.assertEqual(x["mean"],5);self.assertEqual(x["excluded"],{"participation":2,"missing_stat":1})
    def test_signed(self):
        self.assertEqual(summarize([{"participation":"observed","metrics":{"rushing_yards":-4}}],"rushing_yards")["mean"],-4)
    def test_empty(self):
        self.assertIsNone(summarize([],"pts")["mean"])
    def test_invalid_id(self):
        with self.assertRaises(ValueError):player_history("NBA","';drop",2027,"2026-11-30","pts")
    def test_unsupported(self):
        with self.assertRaises(ValueError):player_history("NHL","123",2027,"2026-11-30","pts")
    @patch("research_stats.query",return_value=[])
    def test_as_of(self,q):
        player_history("NBA","123",2027,"2026-11-30","pts")
        self.assertIn("game_date<'2026-11-30'",q.call_args.args[0])
