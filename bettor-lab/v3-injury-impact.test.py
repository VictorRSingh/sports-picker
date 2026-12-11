import importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location("impact",pathlib.Path(__file__).with_name("v3-injury-impact.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def rows(vals):
    return [{"metrics":{"pts":v},"workload":30} for v in vals]
class Tests(unittest.TestCase):
    def test_direction_and_interval(self):
        r=m.contrast(range(10,20),range(15,25))
        self.assertEqual(r["difference"],5)
        self.assertTrue(r["sampleGatePassed"])
        self.assertLess(r["approximateInterval"][0],5)
        self.assertGreater(r["approximateInterval"][1],5)
    def test_sparse_and_constant_samples(self):
        self.assertIsNone(m.contrast([1],[3])["approximateInterval"])
        self.assertIsNone(m.contrast([1]*10,[3]*10)["approximateInterval"])
        self.assertIsNone(m.contrast([], [2])["difference"])
    def test_unknown_and_noninjury_excluded(self):
        g={"observed":rows([10]*10),"explicit_injury":rows([20]*10),"explicit_other_absence":rows([99]*30),"roster_inferred_inactive":rows([99]*30),"unknown":rows([99]*30)}
        r=m.evaluate(g,{2027:g},"pts")["metrics"]
        self.assertEqual(r["pts"]["difference"],10)
        self.assertEqual(r["pts"]["injuryN"],10)
        self.assertEqual(r["pts"]["seasonConsistency"],"insufficient_season_samples")
        self.assertIsNone(r["fga"]["difference"])
    def test_season_conflict(self):
        a={"observed":rows([10]*10),"explicit_injury":rows([20]*10)}
        b={"observed":rows([20]*10),"explicit_injury":rows([10]*10)}
        pooled={k:a[k]+b[k] for k in a}
        r=m.evaluate(pooled,{2026:a,2027:b},"pts")["metrics"]["pts"]
        self.assertEqual(r["difference"],0)
        self.assertEqual(r["seasonConsistency"],"mixed_direction")
        self.assertEqual(m.evaluate(a,{2026:a,2027:a},"pts")["metrics"]["pts"]["seasonConsistency"],"same_direction")
    def test_invalid_values(self):
        with self.assertRaises(ValueError):m.contrast([float("nan")],[1])
        self.assertEqual(m.values([{"metrics":{"pts":True}},{"metrics":{"pts":0}},{"metrics":{}}],"pts"),[0])
if __name__=="__main__":unittest.main()
