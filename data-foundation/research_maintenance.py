"""One-shot local maintenance. Reads existing sources only; no automatic provider polling."""
import json
from research_refresh import refresh
from selection_review import publish
def main():
    manifest=refresh()
    records=publish()
    from public_projection import publish as publish_public, DEST
    if DEST.is_dir():publish_public()
    print(json.dumps({"projection_completed_at":manifest["completed_at"],"review_generated_at":records["generated_at"],"reviewed_records":len(records["records"]),"scope":"local rebuild and game-log reconciliation; source timestamps unchanged"},indent=2))
if __name__=="__main__":main()
