import importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location("audit",pathlib.Path(__file__).with_name("v3-participation-audit.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def h(g,pts=20):
    return {"game_id":g,"player_id":"7","game_date":"2026-11-01","team":"LAL","opponent":"UTA","participation":"observed","identity_status":"both","workload":30,"metrics":{"pts":pts}}
class Tests(unittest.TestCase):
    def test_injury_and_other_absence_remain_distinct(self):
        g="0022600001";k=(m.join.day("2026-11-01"),("LAL","UTA"))
        idx=({g:k},{k:[g]},{(g,"7"):{"team":"LAL","state":"observed","reason":None},(g,"8"):{"team":"LAL","state":"explicit_nonparticipation","reason":"injury"}})
        groups,why=m.classify([h(g)],"8",idx,"LAL","2026-12-10")
        self.assertEqual(len(groups["explicit_injury"]),1)
        idx[2][(g,"8")]["reason"]="coach"
        groups,why=m.classify([h(g)],"8",idx,"LAL","2026-12-10")
        self.assertEqual(len(groups["explicit_other_absence"]),1)
    def test_roster_inference_never_qualifies(self):
        groups={"observed":[h(str(i)) for i in range(10)],"roster_inferred_inactive":[h(str(i)) for i in range(10,30)]}
        r=m.describe(groups,"points",20.5,"over")
        self.assertFalse(r["injurySampleGatePassed"]);self.assertFalse(r["anyExplicitAbsenceSampleGatePassed"])
    def test_distinct_sample_gates(self):
        groups={"observed":[h(str(i)) for i in range(10)],"explicit_injury":[h(str(i)) for i in range(10,15)],"explicit_other_absence":[h(str(i)) for i in range(15,20)]}
        r=m.describe(groups,"points",20.5,"over")
        self.assertFalse(r["injurySampleGatePassed"]);self.assertTrue(r["anyExplicitAbsenceSampleGatePassed"])
    def test_future_and_duplicates_rejected(self):
        with self.assertRaises(ValueError):m.classify([h("1")],"8",({}, {}, {}),"LAL","2026-11-01")
        with self.assertRaises(ValueError):m.classify([h("1"),h("1")],"8",({}, {}, {}),"LAL","2026-12-10")
if __name__=="__main__":unittest.main()
