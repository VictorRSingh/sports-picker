import unittest,datetime
from prospective_readiness import audit_quotes
from odds_sync import normalize
from test_odds_selection import raw,FETCH,NOW
class ReadinessTests(unittest.TestCase):
    def test_provider_pregame_separate_from_freshness(self):
        data={"feeds":[normalize("basketball_nba",raw(),FETCH)]}
        first=audit_quotes(data,NOW);self.assertEqual(first["provider_pregame"],2);self.assertEqual(first["recent_fetch"],2)
        late=audit_quotes(data,datetime.datetime.fromisoformat("2026-12-02T01:00:00Z"))
        self.assertEqual(late["provider_pregame"],0);self.assertEqual(late["recent_fetch"],0)
