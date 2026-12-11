import unittest
from availability import nullable,injury_url
class AvailabilityTests(unittest.TestCase):
    def test_missing(self):
        for x in ("","NA",None):self.assertIsNone(nullable(x))
        self.assertEqual(nullable("Questionable"),"Questionable")
    def test_url(self):
        self.assertTrue(injury_url(2026).endswith("/injuries/injuries_2026.csv"))
