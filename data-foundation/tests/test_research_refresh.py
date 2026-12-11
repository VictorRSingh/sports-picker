import tempfile,unittest,json
from pathlib import Path
from research_refresh import refresh,sha
def research(root):(root/"research.json").write_text('{"version":1}')
def odds(root):(root/"odds.json").write_text('{"version":1,"feeds":[]}')
def context(root):
    (root/"price-context.json").write_text(json.dumps({"version":1,"research_sha256":sha(root/"research.json"),"odds_sha256":sha(root/"odds.json")}))
class RefreshTests(unittest.TestCase):
    def test_valid_publication(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);m=refresh(root,research,odds,context,lambda:[])
            self.assertEqual(m["sha256"]["price-context.json"],sha(root/"price-context.json"))
    def test_failed_stage_retains_previous(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);(root/"research.json").write_text("previous")
            def bad(root):raise ValueError("failed")
            with self.assertRaises(ValueError):refresh(root,research,odds,bad,lambda:[])
            self.assertEqual((root/"research.json").read_text(),"previous")
    def test_catalog_change_retains_previous(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);(root/"research.json").write_text("previous");values=iter([[],[1]])
            with self.assertRaisesRegex(ValueError,"catalog changed"):refresh(root,research,odds,context,lambda:next(values))
            self.assertEqual((root/"research.json").read_text(),"previous")
