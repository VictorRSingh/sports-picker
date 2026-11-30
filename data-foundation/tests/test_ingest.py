import sqlite3,unittest,json
from ingest import SCHEMA,number,date,stat,game,metrics
class IngestTests(unittest.TestCase):
    def setUp(self):
        self.c=sqlite3.connect(":memory:");self.c.executescript(SCHEMA)
        self.c.execute("INSERT INTO sources VALUES('s','url','hash',1,'time')")
        game(self.c,"NFL","g",2025,"2025-09-01",1,"REG","A","B",10,20,"s")
    def tearDown(self):self.c.close()
    def test_missing_not_zero(self):
        self.assertIsNone(number(""));self.assertIsNone(number("NA"));self.assertEqual(number("0"),0);self.assertEqual(number("-4"),-4)
    def test_date(self):self.assertEqual(date("20250318"),"2025-03-18")
    def test_quarantine(self):
        stat(self.c,"NFL","g","","Name","A","B","offense","QB","{}","s",1)
        stat(self.c,"NFL","g","p","Name","C","B","offense","QB","{}","s",2)
        self.assertEqual(self.c.execute("SELECT count(*) FROM rejected").fetchone()[0],2)
        self.assertEqual(self.c.execute("SELECT count(*) FROM player_stats").fetchone()[0],0)
    def test_valid_and_duplicate(self):
        args=(self.c,"NFL","g","p","Name","A","B","offense","QB",metrics({"yards":"-4"},["yards"]),"s",1)
        stat(*args)
        self.assertEqual(json.loads(self.c.execute("SELECT metrics FROM player_stats").fetchone()[0]),{"yards":-4})
        with self.assertRaises(sqlite3.IntegrityError):stat(*args)
if __name__=="__main__":unittest.main()
