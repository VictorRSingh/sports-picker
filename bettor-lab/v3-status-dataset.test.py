import importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location("status",pathlib.Path(__file__).with_name("v3-status-dataset.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def row(pid,**kw):
    return dict(season=2027,game_id="0022600001",team_id="1610612747",player_id=str(pid),played=False,status="dnp",reason="injury",comment="DNP - Injury/Illness",in_box_score=True)|kw
class Tests(unittest.TestCase):
    def test_explicit_inferred_and_unknown(self):
        r=m.audit([row(1),row(2,status="inactive",in_box_score=False,comment=None,reason=None),row(3,comment=None),row(4,played=True,status="played",comment=None,reason=None)],2027)
        self.assertEqual(r["participation"],{"explicit_health_related":1,"explicit_nonparticipation":1,"roster_inferred_inactive":1,"unknown":1,"played":1})
        self.assertEqual(r["regularSeasonRows"],4)
    def test_duplicate_and_invalid_identity(self):
        with self.assertRaises(ValueError):m.audit([row(1),row(1)],2027)
        with self.assertRaises(ValueError):m.audit([row(1,game_id="bad")],2027)
    def test_exclude_nonregular_games(self):
        self.assertEqual(m.audit([row(1,game_id="0012600001")],2027)["regularSeasonRows"],0)
    def test_no_health_inference_from_roster_only(self):
        r=m.audit([row(1,status="inactive",in_box_score=False)],2027)
        self.assertNotIn("explicit_health_related",r["participation"])
if __name__=="__main__":unittest.main()
