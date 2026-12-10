import importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location("join",pathlib.Path(__file__).with_name("v3-status-join.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def fixture():
    teams=[dict(season=2027,team_id="1",nba_abbrev="LAL",is_nba=True),dict(season=2027,team_id="2",nba_abbrev="UTA",is_nba=True)]
    games=[dict(season=2027,game_id="0022600001",game_type="regular_season",game_date="2026-11-01",home_team_id="1",away_team_id="2")]
    rows=[dict(season=2027,game_id="0022600001",team_id="1",player_id="7",played=True,in_box_score=True,status="played",comment=None,reason=None),dict(season=2027,game_id="0022600001",team_id="1",player_id="8",played=False,in_box_score=True,status="dnp",comment="DNP - Injury",reason="injury")]
    h=dict(game_id="22600001",game_date="2026-11-01",team="LAL",opponent="UTA",player_id="7",identity_status="both",participation="observed")
    return games,teams,rows,h
class Tests(unittest.TestCase):
    def test_exact_nba_and_unique_propline_game(self):
        g,t,s,h=fixture();idx=m.build_index(g,t,s,2027,"2026-12-10")
        self.assertEqual(m.match_history(h,"8",idx)["state"],"explicit_nonparticipation")
        self.assertEqual(m.match_history(dict(h,game_id="pl-1"),"8",idx)["nbaGameId"],"0022600001")
    def test_missing_and_inferred_are_not_explicit(self):
        g,t,s,h=fixture();s[1].update(in_box_score=False,status="inactive",reason=None,comment=None)
        idx=m.build_index(g,t,s,2027,"2026-12-10")
        self.assertEqual(m.match_history(h,"8",idx)["state"],"roster_inferred_inactive")
        self.assertEqual(m.match_history(h,"9",idx)["state"],"unknown")
    def test_wrong_date_team_or_future_excluded(self):
        g,t,s,h=fixture();idx=m.build_index(g,t,s,2027,"2026-11-01")
        self.assertEqual(m.match_history(h,"8",idx)["state"],"unknown")
        idx=m.build_index(g,t,s,2027,"2026-12-10")
        self.assertEqual(m.match_history(dict(h,game_date="2026-11-02"),"8",idx)["state"],"unknown")
        self.assertEqual(m.match_history(dict(h,team="UTA",opponent="LAL"),"8",idx)["state"],"unknown")
    def test_ambiguous_match_or_duplicate_fails(self):
        g,t,s,h=fixture();g.append(dict(g[0],game_id="0022600002"))
        idx=m.build_index(g,t,s,2027,"2026-12-10")
        self.assertEqual(m.match_history(dict(h,game_id="pl-1"),"8",idx)["state"],"unknown")
        with self.assertRaises(ValueError):m.build_index(g,t,s+[s[0]],2027,"2026-12-10")
if __name__=="__main__":unittest.main()
