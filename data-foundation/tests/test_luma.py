import unittest
from luma_nba import validate,COLS
class LumaTests(unittest.TestCase):
    def page(self):
        return {"ok":True,"columns":COLS,"warehouse_version":"test","rows":[[2027,"regular",22600001,"2026-10-20",1,"A","B",True,"W",20,1,2,0,0,0,0,0,1,1,2,0,0,1,0,2,-1]]}
    def test_accept_negative_plus_minus(self):
        self.assertEqual(list(validate(self.page(),2027))[0]["plus_minus"],-1)
    def test_reject_wrong_season(self):
        with self.assertRaises(ValueError):list(validate(self.page(),2026))
    def test_reject_negative_points(self):
        p=self.page();p["rows"][0][-2]=-1
        with self.assertRaises(ValueError):list(validate(p,2027))
    def test_reject_team_identity(self):
        p=self.page();p["rows"][0][6]="A"
        with self.assertRaises(ValueError):list(validate(p,2027))
