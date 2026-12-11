"""Publish diagnostic model status only, never experimental estimates."""
import json
from pathlib import Path
from app_projection import ROOT
from probability_context import OUT,MODEL
from probability_experiment import OUT as THRESHOLD_OUT
from research_refresh import validate
from evidence_ledger import now
from propline_sync import save

def build(root=ROOT,context_path=OUT,threshold_path=THRESHOLD_OUT):
    hashes=validate(root)
    context=json.loads(context_path.read_text())
    threshold=json.loads(threshold_path.read_text())
    if context.get("model")!=MODEL or context.get("prediction_display_allowed") is not False:
        raise ValueError("unexpected model report")
    if threshold.get("projection_sha256")!=hashes:
        raise ValueError("experimental report not bound to current projection")
    if threshold.get("prediction_display_allowed") is not False:raise ValueError("unexpected forecast permission")
    tasks=[]
    for league,metrics in context["results"].items():
        for metric,r in metrics.items():
            scores=r["scores"]
            tasks.append({"league":league,"metric":metric,"n":scores["blend"]["n"],"baseline_brier":scores["blend"]["brier"],"context_brier":scores["combined"]["brier"]})
    return {"version":1,"model":MODEL,"generated_at":now().isoformat(),"projection_sha256":hashes,"prediction_display_allowed":False,"evaluation_scope":"retrospective synthetic thresholds, not independent prospective validation","tasks":tasks}
def publish(root=ROOT):
    if root.is_symlink() or not root.is_dir() or root.stat().st_mode&0o077:raise ValueError("private directory required")
    d=build(root)
    save(root/"model-status.json",d)
    print("Model diagnostic export:",len(d["tasks"]),"tasks; predictions disabled")
if __name__=="__main__":publish()
