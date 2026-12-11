import unittest,tempfile
from pathlib import Path
from prospective_runner import run
from prospective_capture import PROTOCOL
from unittest.mock import Mock

class RunnerTests(unittest.TestCase):
    def test_empty_not_written(self):
        writer=Mock()
        r=run(True,lambda:{"records":[],"excluded":[{"reason":"stale"}],"model_exclusions":{}},writer)
        self.assertFalse(r["recorded"]);self.assertEqual(r["exclusions"],{"stale":1});writer.assert_not_called()
    def test_preview_no_write(self):
        writer=Mock()
        r=run(False,lambda:{"records":[{}],"excluded":[],"model_exclusions":{}},writer)
        self.assertEqual(r["eligible"],1);writer.assert_not_called()
    def test_nonempty_snapshot_verified(self):
        with tempfile.TemporaryDirectory() as d:
            r=run(True,lambda:{"protocol":PROTOCOL,"records":[{}],"excluded":[],"model_exclusions":{}},root=Path(d)/"archive")
            self.assertTrue(r["recorded"]);self.assertTrue((Path(d)/"archive"/r["snapshot"]).exists())
