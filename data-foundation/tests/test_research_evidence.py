import unittest
from unittest.mock import patch
from research_evidence import distribution,threshold_counts,evidence,workload,teammate_context,opponent_context,injury_context,report,inputs
def row(v=0,game="g",team="A",part="observed",status="both",w=20):
    return {"game_id":game,"team":team,"opponent":"B","participation":part,"identity_status":status,"workload":w,"metrics":{"pts":v,"min":w,"receiving_yards":v}}
class EvidenceTests(unittest.TestCase):
    def test_distribution(self):
        x=distribution([-5,0,5,10,15]);self.assertEqual(x["median"],5);self.assertEqual(x["p25"],0);self.assertEqual(x["p75"],10)
        self.assertIsNone(distribution([])["mean"]);self.assertIsNone(distribution([1])["sd"])
    def test_thresholds(self):
        x=threshold_counts([9,10,11],10,"over");self.assertEqual((x["hits"],x["misses"],x["equal_excluded"]),(1,1,1))
        self.assertEqual(threshold_counts([9,10,11],10,"at_least")["hits"],2)
        self.assertEqual(threshold_counts([9,10,11],10,"under")["hits"],1)
        self.assertEqual(threshold_counts([9,10,11],10,"at_most")["hits"],2)
        with self.assertRaises(ValueError):threshold_counts([],float("nan"),"over")
    def test_exclusions(self):
        x=evidence([row(0),row(-3),row(20,part="unknown"),row(20,status="name_conflict"),row(None)],"pts")
        self.assertEqual(x["season"]["n"],2);self.assertEqual(x["season"]["mean"],-1.5)
        self.assertEqual((x["excluded_participation"],x["excluded_identity"],x["excluded_metric"]),(1,1,1))
    def test_recent_does_not_backfill_missing(self):
        x=evidence([row(None) for _ in range(5)]+[row(20)],"pts")
        self.assertEqual(x["last_five_appearances"]["n"],0);self.assertEqual(x["preceding_ten_appearances"]["n"],1)
    def test_workload(self):
        x=workload([row(w=30) for _ in range(5)]+[row(w=20) for _ in range(10)],"NBA")
        self.assertEqual(x["minutes"]["mean_delta"],10)
        self.assertIsNone(workload([row()],"NBA")["minutes"]["mean_delta"])
    @patch("research_evidence.history")
    def test_teammate_missing_not_absent(self,h):
        h.return_value=[row(game="1"),row(game="2",part="zero_minutes"),row(game="3",team="C")]
        x=teammate_context([row(game=str(i)) for i in range(1,5)],"NBA","123",2027,"2026-11-30","pts")
        self.assertEqual([x[k]["season"]["n"] for k in ("both_observed","teammate_zero_workload","teammate_unknown")],[1,1,2])
    @patch("research_evidence.query")
    def test_opponent_excludes_incomplete_games(self,q):
        q.return_value=[row(5,game="1"),row(10,game="1"),row(2,game="2"),row(3,game="2",part="unknown")]
        x=opponent_context("NFL","B",2026,"2026-11-30","receiving_yards","WR")
        self.assertEqual(x["observed_player_totals"]["mean"],15);self.assertEqual(x["excluded_incomplete_groups"],1)
    def test_unsupported(self):
        with self.assertRaises(ValueError):inputs("NBA",2024,"2026-11-30","pts")
        with self.assertRaises(ValueError):opponent_context("NBA","B",2027,"2026-11-30","pts","G")
        self.assertEqual(injury_context("NBA","123",2027,"2026-11-30")["status"],"unavailable")
    @patch("research_evidence.query",return_value=[])
    def test_injury_unknown(self,q):
        self.assertEqual(injury_context("NFL","00-123",2026,"2026-11-30")["status"],"unknown")
        self.assertIn("2026-11-30",q.call_args.args[0])
