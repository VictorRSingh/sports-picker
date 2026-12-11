import unittest
from participation import pct,integer
from postgres_import import pgtype,ident
class ParticipationTests(unittest.TestCase):
    def test_counts(self):
        self.assertEqual(integer("0"),0)
        self.assertIsNone(integer("NA"))
        with self.assertRaises(ValueError):integer("-1")
    def test_pct(self):
        self.assertEqual(pct("0.5"),.5)
        for x in ("-0.1","1.1","inf"):
            with self.assertRaises(ValueError):pct(x)
    def test_schema_types(self):
        self.assertEqual(pgtype("metrics","TEXT"),"jsonb")
        self.assertEqual(pgtype("game_date","TEXT"),"date")
        self.assertEqual(ident('a"b'),'"a""b"')
