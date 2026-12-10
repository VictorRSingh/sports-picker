import unittest
from app_projection import attach_recent
def row(i,**kw):
    r={"player_id":"p1","team":"AAA","game_id":str(i),"game_date":f"2026-11-{i:02d}","participation":"observed","identity_status":"exact","metrics":{"pts":i,"reb":None,"private":999}}
    r.update(kw);return r
def report():
    return {"history_as_of_exclusive":"2026-12-06","players":[{"historical_player_id":"p1","team":"AAA","performance":{"pts":{},"reb":{}}},{"historical_player_id":None,"team":"AAA","performance":{}}]}
class RecentTests(unittest.TestCase):
    def test_same_team_cutoff_and_limit(self):
        r=report();attach_recent(r,[row(i) for i in range(1,21)]+[row(21,team="BBB"),row(22,participation="unknown"),row(23,identity_status="name_conflict")])
        h=r["players"][0]["recent_observations"]
        self.assertEqual(len(h),15)
        self.assertEqual([x["metrics"]["pts"] for x in h],list(range(6,21)))
        self.assertTrue(all(set(x)=={"date","team","metrics"} and set(x["metrics"])=={"pts","reb"} and x["metrics"]["reb"] is None for x in h))
        self.assertEqual(r["players"][1]["recent_observations"],[])
    def test_zero_and_missing(self):
        r=report();attach_recent(r,[row(1,metrics={"pts":0,"reb":"bad"}),row(2,metrics={"reb":False})])
        self.assertEqual([x["metrics"] for x in r["players"][0]["recent_observations"]],[{"pts":0,"reb":None},{"pts":None,"reb":None}])
    def test_cutoff_rejects_same_day(self):
        with self.assertRaisesRegex(ValueError,"cutoff"):attach_recent(report(),[row(1,game_date="2026-12-06")])
