import hashlib,json,tempfile,unittest
from pathlib import Path
from public_projection import publish

class PublicProjectionTests(unittest.TestCase):
    def test_allowlist_only_and_binding(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);source=root/"private";dest=root/"public";source.mkdir()
            (source/"research.json").write_text("{}")
            (source/"odds.json").write_text("{}")
            h=hashlib.sha256(b"{}").hexdigest()
            (source/"price-context.json").write_text(json.dumps({"version":1,"odds_sha256":h,"research_sha256":h}))
            (source/"selection-review.json").write_text("private")
            (source/"ai-summary.json").write_text("private")
            publish(source,dest)
            self.assertEqual({p.name for p in dest.iterdir()},{"research.json","odds.json","price-context.json"})
            self.assertTrue(all(p.stat().st_mode&0o077==0 for p in dest.iterdir()))
