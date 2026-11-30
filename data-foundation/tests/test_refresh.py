import sqlite3,tempfile,unittest
from pathlib import Path
from refresh import verify
from nhl_season import parse
class RefreshTests(unittest.TestCase):
    def test_reduced_snapshot_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            old=Path(d)/"old.sqlite";new=Path(d)/"new.sqlite"
            for path,n in [(old,100),(new,10)]:
                with sqlite3.connect(path) as c:
                    c.execute("CREATE TABLE t(x INTEGER)")
                    c.executemany("INSERT INTO t VALUES (?)",[(i,) for i in range(n)])
            with self.assertRaises(ValueError):verify(new,old,"SELECT count(*) FROM t")
            with sqlite3.connect(old) as c:self.assertEqual(c.execute("SELECT count(*) FROM t").fetchone()[0],100)
    def test_missing_snapshot_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/"bad.sqlite"
            with sqlite3.connect(p) as c:c.execute("CREATE TABLE t(x INTEGER)")
            with self.assertRaises(ValueError):verify(p,Path(d)/"none.sqlite","SELECT count(*) FROM t")
if __name__=="__main__":unittest.main()
