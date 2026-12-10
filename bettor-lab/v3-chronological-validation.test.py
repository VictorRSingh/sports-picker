import datetime as dt,importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location("validation",pathlib.Path(__file__).with_name("v3-chronological-validation.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
BASE=("all_regular_teammates_played","starter")
INJ=("one_injury_absence","starter")
def fixture(n=42):
    rows=[]
    for i in range(n):
        day=dt.date(2026,10,1)+dt.timedelta(days=i)
        state,role=BASE if i%4<2 else INJ
        rows.append({"game_date":day.isoformat(),"game_id":str(i),"workload":30,"metrics":{"pts":10 if state==BASE[0] else 20},"context":{"state":state,"subjectRole":role}})
    return rows
def target(rows,variant,metric="pts"):
    return next(r for r in rows if r["variant"]==variant and r["metric"]==metric)
class Tests(unittest.TestCase):
    def test_fixed_holdout_and_strict_training_dates(self):
        rows=m.walk(fixture(),"2026-11-01","2026-12-10")
        self.assertTrue(rows)
        self.assertTrue(all(r["lastTrainingDay"]<r["day"] and r["day"]>="2026-11-01" for r in rows))
    def test_target_outcome_never_changes_own_estimate(self):
        rows=fixture(41);start=rows[-1]["game_date"]
        a=m.walk(rows,start,"2026-12-10")
        rows[-1]["metrics"]["pts"]=999
        b=m.walk(rows,start,"2026-12-10")
        for x,y in zip(a,b):
            self.assertEqual(x["estimate"],y["estimate"]);self.assertEqual(x["baseline"],y["baseline"])
    def test_target_context_does_not_change_lagged_estimate(self):
        rows=fixture(41);start=rows[-1]["game_date"]
        a=m.walk(rows,start,"2026-12-10")
        rows[-1]["context"]={"state":"unknown"}
        b=m.walk(rows,start,"2026-12-10")
        self.assertEqual(target(a,"lagged_context"),target(b,"lagged_context"))
        self.assertFalse(target(b,"retrospective_oracle")["active"])
    def test_future_changes_never_change_earlier_predictions(self):
        rows=fixture();a=m.walk(rows,"2026-11-01","2026-12-10")
        rows[-1]["metrics"]["pts"]=999
        rows[-1]["context"]={"state":"unknown"}
        b=m.walk(rows,"2026-11-01","2026-12-10")
        last=rows[-1]["game_date"]
        self.assertEqual([r for r in a if r["day"]<last],[r for r in b if r["day"]<last])
    def test_unknown_sparse_and_stale_lag_fallback(self):
        rows=fixture(15);start=rows[-1]["game_date"]
        a=m.walk(rows,start,"2026-12-10")
        self.assertTrue(all(not r["active"] and r["baseline"]==r["estimate"] for r in a))
        rows=fixture(41);rows[-1]["game_date"]="2026-12-01"
        b=m.walk(rows,"2026-12-01","2026-12-10")
        self.assertIsNone(target(b,"lagged_context")["context"])
        self.assertFalse(target(b,"lagged_context")["active"])
    def test_duplicate_and_future_rejected(self):
        rows=fixture()
        with self.assertRaises(ValueError):m.walk(rows+[rows[-1]],"2026-11-01","2026-12-10")
        with self.assertRaises(ValueError):m.walk(rows,"2026-10-15","2026-11-01")
    def test_paired_errors_and_fallback_counts(self):
        rows=[{"variant":"lagged_context","metric":"pts","actual":10,"baseline":12,"estimate":11,"active":True},{"variant":"lagged_context","metric":"pts","actual":10,"baseline":14,"estimate":14,"active":False}]
        s=m.summarize(rows)["lagged_context:pts"]
        self.assertEqual(s["all"]["baselineMAE"],3)
        self.assertEqual(s["all"]["variantMAE"],2.5)
        self.assertEqual(s["activated"]["n"],1)
        self.assertEqual(s["fallbackCount"],1)
if __name__=="__main__":unittest.main()
