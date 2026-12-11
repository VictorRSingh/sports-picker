import fcntl,json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
from public_projection import publish
from research_refresh import sha
FILES={"research.json","odds.json","price-context.json"}
def bundle(root,generated="2026-12-06T14:05:00+00:00",flags=False):
    root.mkdir(mode=0o700,exist_ok=True)
    research={"version":1,"generated_at":generated,"leagues":{l:{"predictions_enabled":flags,"odds_enabled":False} for l in ("NBA","NFL","NHL","MLB")},"events":[{"players":[{}]}]}
    (root/"research.json").write_text(json.dumps(research))
    (root/"odds.json").write_text(json.dumps({"version":1,"feeds":[{"sport":"basketball_nba","fetched_at":"2026-12-01T09:00:00+00:00","rows":[]}]}))
    (root/"price-context.json").write_text(json.dumps({"version":1,"research_sha256":sha(root/"research.json"),"odds_sha256":sha(root/"odds.json")}))
class PublicProjectionTests(unittest.TestCase):
    def test_allowlist_only_and_binding(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);source=root/"private";dest=root/"public";bundle(source)
            for name in ("selection-review.json","ai-summary.json","cp6-model-diagnostics.json"):
                (source/name).write_text("private")
            receipt=root/"receipt.json"
            result=publish(source,dest,receipt)
            self.assertEqual({p.name for p in dest.iterdir()},FILES)
            self.assertTrue(all(p.stat().st_mode&0o077==0 for p in dest.iterdir()))
            self.assertEqual(result["odds"][0]["fetched_at"],"2026-12-01T09:00:00+00:00")
            self.assertEqual(result["sha256"],{n:sha(dest/n) for n in FILES})
            self.assertEqual(json.loads(receipt.read_text()),result)
    def test_bad_binding_retains_public(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);source=root/"private";dest=root/"public";bundle(source);publish(source,dest)
            old={n:sha(dest/n) for n in FILES}
            (source/"research.json").write_text("{}")
            with self.assertRaises(ValueError):publish(source,dest)
            self.assertEqual(old,{n:sha(dest/n) for n in FILES})
    def test_disabled_flags_and_extra_destination(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);source=root/"private";dest=root/"public";bundle(source,flags=True)
            with self.assertRaisesRegex(ValueError,"research flags"):publish(source,dest)
            bundle(source);(dest/"unexpected.json").write_text("{}")
            with self.assertRaisesRegex(ValueError,"unexpected public"):publish(source,dest)
    def test_source_lock_and_rollback(self):
        with tempfile.TemporaryDirectory() as d:
            root=Path(d);source=root/"private";dest=root/"public";bundle(source);publish(source,dest)
            old={n:sha(dest/n) for n in FILES};bundle(source,generated="2026-12-07T12:00:00+00:00")
            with (source/".bundle.lock").open("a") as lock:
                fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
                with self.assertRaises(BlockingIOError):publish(source,dest)
            import os
            replace=os.replace
            def fail_once(src,dst):
                if Path(src).name=="odds.json" and Path(src).parent.name.startswith(".public-stage-"):raise OSError("synthetic failure")
                return replace(src,dst)
            with patch("public_projection.os.replace",side_effect=fail_once):
                with self.assertRaises(OSError):publish(source,dest)
            self.assertEqual(old,{n:sha(dest/n) for n in FILES})
