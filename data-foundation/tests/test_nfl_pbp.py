import unittest
from nfl_pbp import val,nullable
class PbpTests(unittest.TestCase):
    def test_signed(self):
        self.assertEqual(val("-8"),-8)
        self.assertEqual(val("0"),0)
        self.assertEqual(val("1.25"),1.25)
    def test_null(self):
        for v in (None,"","NA"):
            self.assertIsNone(val(v))
            self.assertIsNone(nullable(v))
    def test_nonfinite(self):
        for v in ("nan","inf","-inf"):
            with self.assertRaises(ValueError):val(v)
