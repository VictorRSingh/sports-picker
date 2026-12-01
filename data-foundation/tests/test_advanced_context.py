import unittest
from advanced_context import team_codes,opponent_totals,teammate_split
def row(game,player,team,opp,participation="observed",value=5):
    return {"game_id":game,"player_id":player,"team":team,"opponent":opp,"participation":participation,"identity_status":"both","metrics":{"pts":value}}
class AdvancedContextTests(unittest.TestCase):
    def test_conflicting_team_alias(self):
        rows=[{"team_name":"A","team":"X"},{"team_name":"A","team":"Y"},{"team_name":"B","team":"X"}]
        self.assertEqual(team_codes(rows,{"X","Y"}),{"B":"X"})
    def test_observed_totals(self):
        rows=[row("g","1","X","Y",value=3),row("g","2","X","Y",value=4),row("h","1","X","Y",value=None),row("i","1","X","Y","unknown")]
        result=opponent_totals(rows,"Y","pts")
        self.assertEqual(result["distribution"]["mean"],7)
        self.assertEqual(result["excluded_groups"],2)
    def test_missing_teammate_not_absent(self):
        own=[row("g","1","X","Y"),row("h","1","X","Y"),row("i","1","X","Y")]
        other=[row("g","2","X","Y"),row("h","2","X","Y","zero_minutes")]
        split=teammate_split(own,other,["pts"])
        self.assertEqual([split[k]["appearances"] for k in ("both_observed","zero_workload","unknown")],[1,1,1])
    def test_ambiguous_teammate(self):
        own=[row("g","1","X","Y")];other=[row("g","2","X","Y"),row("g","2","X","Y","zero_minutes")]
        self.assertEqual(teammate_split(own,other,["pts"])["unknown"]["appearances"],1)
