import unittest,tempfile,json
from pathlib import Path
from selection_review import publish
class ExportTests(unittest.TestCase):
    def test_private_review_export(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);r=publish(root,lambda:{"version":1,"records":[]})
            self.assertEqual(json.loads((root/"selection-review.json").read_text()),r)
            self.assertEqual((root/"selection-review.json").stat().st_mode&0o077,0)
    def test_bad_review_retains_prior(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);path=root/"selection-review.json";path.write_text("previous")
            def fail():raise ValueError("review failed")
            with self.assertRaises(ValueError):publish(root,fail)
            self.assertEqual(path.read_text(),"previous")
