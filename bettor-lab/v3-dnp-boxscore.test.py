import importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location("box",pathlib.Path(__file__).with_name("v3-dnp-boxscore.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
gid="0022600001"
def player(pid,played,mins,reason=None):
    return {"personId":pid,"played":played,"statistics":{"minutes":mins},"notPlayingReason":reason}
def fixture():
    return {"game":{"gameId":gid,"gameStatus":3,"homeTeam":{"teamTricode":"LAL","players":[player(1,"1","PT30M12S"),player(2,"0","PT00M00.00S","INACTIVE"),player(3,"0","PT00M00S")]},"awayTeam":{"teamTricode":"UTA","players":[player(4,"1","PT12M")]}}}
class Tests(unittest.TestCase):
    def test_explicit_and_unknown(self):
        rows=m.parse_boxscore(fixture(),gid,"LAL","UTA")
        self.assertEqual([r["state"] for r in rows],["observed","explicit_nonparticipation","unknown","observed"])
    def test_nonfinal_rejected(self):
        f=fixture();f["game"]["gameStatus"]=2
        with self.assertRaises(ValueError):m.parse_boxscore(f,gid,"LAL","UTA")
    def test_conflicting_identity_rejected(self):
        f=fixture();f["game"]["awayTeam"]["players"][0]["personId"]=1
        with self.assertRaises(ValueError):m.parse_boxscore(f,gid,"LAL","UTA")
    def test_no_inferred_absence_from_missing_player(self):
        f=fixture();f["game"]["homeTeam"]["players"].pop(1)
        self.assertNotIn("2",[r["playerId"] for r in m.parse_boxscore(f,gid,"LAL","UTA")])
if __name__=="__main__":unittest.main()
