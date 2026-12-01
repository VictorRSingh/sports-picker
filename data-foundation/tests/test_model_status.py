import tempfile,unittest,json,hashlib
from pathlib import Path
from model_status import build
from probability_context import MODEL
from research_refresh import validate

class StatusTests(unittest.TestCase):
    def test_export_diagnostics_only(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d); (root/"research.json").write_text("{}");(root/"odds.json").write_text("{}")
            h=hashlib.sha256(b"{}").hexdigest()
            (root/"price-context.json").write_text(json.dumps({"version":1,"odds_sha256":h,"research_sha256":h}))
            context=root/"context"; threshold=root/"threshold"
            context.write_text(json.dumps({"model":MODEL,"prediction_display_allowed":False,"results":{"NBA":{"pts":{"scores":{"blend":{"n":100,"brier":.25},"combined":{"n":100,"brier":.24}}}}}}))
            threshold.write_text(json.dumps({"projection_sha256":validate(root),"prediction_display_allowed":False,"estimates":[{"experimental":{"over":.9}}]}))
            r=build(root,context,threshold)
            self.assertFalse(r["prediction_display_allowed"])
            self.assertNotIn("estimates",r)
            self.assertEqual(r["tasks"][0]["n"],100)
            (root/"odds.json").write_text('{"changed":true}')
            with self.assertRaises(ValueError):build(root,context,threshold)
