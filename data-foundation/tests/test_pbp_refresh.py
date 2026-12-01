import sqlite3,tempfile,unittest
from pathlib import Path
from pbp_refresh import validate
class RefreshCoverageTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name)
        for name in ("old","new"):
            with sqlite3.connect(self.root/name) as c:
                c.execute("CREATE TABLE play(season INTEGER,game_id TEXT,game_date TEXT)")
                c.executemany("INSERT INTO play VALUES(?,?,?)",[(y,str(y),f"{y}-10-01") for y in range(2021,2027)])
        with sqlite3.connect(self.root/"core") as c:
            c.execute("CREATE TABLE games(league TEXT,season INTEGER,game_id TEXT,home_score INTEGER,away_score INTEGER)")
            c.executemany("INSERT INTO games VALUES(?,?,?,?,?)",[("NFL",2026,"2026",20,10),("NFL",2026,"next",None,None)])
    def check(self):
        return validate(self.root/"old",self.root/"new",self.root/"core")
    def test_unchanged(self):
        self.assertEqual(self.check()["records"],6)
    def test_missing_historical_season(self):
        with sqlite3.connect(self.root/"new") as c:c.execute("DELETE FROM play WHERE season=2022")
        with self.assertRaises(ValueError):self.check()
    def test_game_regression(self):
        with sqlite3.connect(self.root/"new") as c:c.execute("UPDATE play SET game_id='other' WHERE season=2026")
        with self.assertRaises(ValueError):self.check()
    def test_nonfinal_game(self):
        with sqlite3.connect(self.root/"new") as c:c.execute("INSERT INTO play VALUES(2026,'next','2026-10-08')")
        with self.assertRaises(ValueError):self.check()
    def test_missing_completed_game_reported(self):
        with sqlite3.connect(self.root/"core") as c:c.execute("UPDATE games SET home_score=14,away_score=7 WHERE game_id='next'")
        self.assertEqual(self.check()["missing_completed_games"],1)
