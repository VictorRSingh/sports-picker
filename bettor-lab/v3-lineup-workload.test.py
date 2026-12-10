import importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location("lineup",pathlib.Path(__file__).with_name("v3-lineup-workload.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def fixture(absent=(),inferred=(),subject_bench=False):
    games=[];statuses=[]
    teams=[dict(season=2027,team_id="1",nba_abbrev="LAL",is_nba=True),dict(season=2027,team_id="2",nba_abbrev="UTA",is_nba=True)]
    for i in range(1,12):
        gid=f"002260{i:04d}";day=f"2026-11-{i:02d}"
        games.append(dict(season=2027,game_id=gid,game_type="regular_season",game_date=day,home_team_id="1",away_team_id="2"))
        current=i==11
        removed=set(absent)|set(inferred) if current else set()
        starters=[p for p in range(1,6) if p not in removed and not (current and subject_bench and p==1)]
        starters+=list(range(6,6+5-len(starters)))
        for pid in range(1,11):
            state="inactive" if current and pid in inferred else "dnp" if current and pid in absent else "played"
            statuses.append(dict(season=2027,game_id=gid,team_id="1",player_id=str(pid),starter=pid in starters,played=state=="played",in_box_score=state!="inactive",status=state,comment="DNP - Injury" if state=="dnp" else None,reason="injury" if state=="dnp" else None))
    row=dict(game_id="0022600011",game_date="2026-11-11",team="LAL",opponent="UTA",player_id="1",participation="observed",identity_status="both",workload=30,metrics={"pts":20})
    return games,teams,statuses,row
class Tests(unittest.TestCase):
    def context(self,*args,**kw):
        g,t,s,r=fixture(*args,**kw)
        return m.context(r,m.build_lineups(g,t,s,2027,"2026-12-10"))
    def test_one_multiple_and_baseline(self):
        self.assertEqual(self.context()["state"],"all_regular_teammates_played")
        self.assertEqual(self.context(absent=(2,))["state"],"one_injury_absence")
        self.assertEqual(self.context(absent=(2,3))["state"],"multiple_injury_absences")
    def test_inferred_absence_never_counts_as_injury(self):
        self.assertEqual(self.context(absent=(2,),inferred=(3,))["state"],"mixed_or_unknown")
    def test_subject_role_separate(self):
        self.assertEqual(self.context(absent=(2,),subject_bench=True)["subjectRole"],"bench")
    def test_future_lineups_not_used(self):
        g,t,s,r=fixture(absent=(2,))
        r.update(game_id="0022600003",game_date="2026-11-03")
        self.assertEqual(m.context(r,m.build_lineups(g,t,s,2027,"2026-12-10"))["why"],"insufficient prior complete lineups")
    def test_incomplete_current_lineup(self):
        g,t,s,r=fixture()
        for x in s:
            if x["game_id"]==r["game_id"] and x["player_id"]=="5":x["starter"]=False
        self.assertEqual(m.context(r,m.build_lineups(g,t,s,2027,"2026-12-10"))["why"],"current lineup incomplete")
    def test_workload_metrics_never_pool_subject_roles(self):
        row={"workload":20,"metrics":{"pts":10,"fga":9}}
        other={"workload":30,"metrics":{"pts":15,"fga":13}}
        g={("starter","all_regular_teammates_played"):[row]*10,("starter","one_injury_absence"):[other]*10,("bench","one_injury_absence"):[other]*30}
        r=m.summarize(g)
        self.assertEqual(r["starter:one_injury_absence"]["metrics"]["minutes"]["difference"],10)
        self.assertEqual(r["starter:one_injury_absence"]["metrics"]["fga"]["difference"],4)
        self.assertFalse(r["bench:one_injury_absence"]["metrics"]["minutes"]["sampleGatePassed"])
if __name__=="__main__":unittest.main()
