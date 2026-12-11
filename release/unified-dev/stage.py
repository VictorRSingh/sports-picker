"""Assemble a separate unified development image; public/private staging stays unchanged."""
import argparse,hashlib,json,shutil,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
REPO=HERE.parents[1]
sys.path.insert(0,str(REPO/"release/research-only"))
from stage import stage,replace_once
def unified(dest):
    dest=Path(dest)
    stage(dest,"public")
    # Same-origin form submissions must retain Origin; cross-origin referrers stay suppressed.
    headers=dest/"next.config.ts"
    headers.write_text(replace_once(headers.read_text(),'{key:"Referrer-Policy",value:"no-referrer"}','{key:"Referrer-Policy",value:"same-origin"}'))
    def copy(src,rel):
        p=dest/rel;p.parent.mkdir(parents=True,exist_ok=True)
        if src.is_symlink() or not src.is_file():raise ValueError("Invalid source")
        shutil.copyfile(src,p)
    for name in ("BettorLabDashboard","HistoricalDecisionExplorer"):
        rel=f"src/components/research/{name}.tsx";copy(REPO/rel,rel)
    for src,rel in (("auth-core.ts","src/lib/unifiedAuth.ts"),("auth-guard.ts","src/lib/unifiedGuard.ts"),("auth-route.ts","src/app/api/owner-session/route.ts"),("login-page.tsx","src/app/owner-login/page.tsx"),("workspace-nav.tsx","src/components/research/WorkspaceNav.tsx"),("research-layout.tsx","src/app/research-preview/layout.tsx"),("lab-layout.tsx","src/app/research-preview/bettor-lab/layout.tsx"),("shadow-view.ts","src/lib/unifiedShadowView.ts"),("shadow-components.tsx","src/components/research/UnifiedShadow.tsx"),("player-image.ts","src/lib/unifiedPlayerImage.ts"),("player-avatar.tsx","src/components/research/UnifiedPlayerAvatar.tsx"),("performance-view.ts","src/lib/unifiedPerformanceView.ts"),("performance-panel.tsx","src/components/research/UnifiedPerformance.tsx")):
        copy(HERE/src,rel)
    prefix="src/app/research-preview/bettor-lab/"
    for suffix in ("page.tsx","retrospective/page.tsx","shadow/page.tsx"):
        rel=prefix+suffix;copy(REPO/rel,rel);p=dest/rel;s=p.read_text()
        guard='if(process.env.SPORTS_RESEARCH_PRIVATE_PREVIEW!=="1"||process.env.SPORTS_DESKTOP_RESEARCH!=="1")notFound();'
        target={"page.tsx":"daily","retrospective/page.tsx":"history","shadow/page.tsx":"shadow"}[suffix]
        s=replace_once(s,guard,f'await requireBettorOwner("{target}");')
        s=replace_once(s,'import {notFound} from "next/navigation";','import {requireBettorOwner} from "@/lib/unifiedGuard";')
        if suffix=="page.tsx":
            s=replace_once(s,'<nav className="mb-4 flex gap-3 text-sm" aria-label="Experiment cohorts">','<nav className="mb-4 flex flex-wrap gap-3 text-sm" aria-label="Experiment cohorts">')
            s=replace_once(s,'<a className="sp-nav-link" href="/research-preview/bettor-lab/retrospective">Retrospective</a><a className="sp-nav-link" href="/research-preview/bettor-lab/shadow">V3 Shadow research</a>','')
        if suffix=="shadow/page.tsx":
            s=replace_once(s,'<nav className="flex gap-3 text-sm"><a className="sp-nav-link" href="/research-preview/bettor-lab">V2 Bettor Lab</a><span aria-current="page">V3 Shadow research</span></nav>','')
            s=replace_once(s,'<header><p className="text-xs uppercase tracking-wider text-slate-400">','<header className="rounded-xl border border-slate-700 bg-slate-900/40 p-4"><p className="text-xs uppercase tracking-wider text-slate-400">')
            s=replace_once(s,'import {requireBettorOwner} from "@/lib/unifiedGuard";','import {requireBettorOwner} from "@/lib/unifiedGuard";\nimport {FrozenExplorer,PairedCharts} from "@/components/research/UnifiedShadow";')
            s=replace_once(s,'searchParams:Promise<{day?:string;metric?:string}>','searchParams:Promise<Record<string,string|string[]|undefined>>')
            s=replace_once(s,'const day=q.day&&date.test(q.day)&&days.includes(q.day)?q.day:days[0];','const day=typeof q.day==="string"&&date.test(q.day)&&days.includes(q.day)?q.day:days[0];')
            s=replace_once(s,' const selected=metrics.includes(q.metric??"")?q.metric:"all";\n const rows=a?.rows.filter(r=>selected==="all"||r.metric===selected)??[];\n','')
            s=replace_once(s,'   <section className="space-y-2"><h2 className="text-xl font-semibold">Baseline comparison</h2>','   <PairedCharts scores={report?.scores??null} metrics={metrics} settled={settled}/>\n   <section className="space-y-2"><h2 className="text-xl font-semibold">Baseline comparison</h2>')
            start='<section className="space-y-3"><h2 className="text-xl font-semibold">Frozen observations</h2>'
            end='\n  </>}'
            if s.count(start)!=1 or s.count(end)!=1:raise ValueError("Unexpected observations section")
            i=s.index(start);j=s.index(end,i)
            s=s[:i]+'<FrozenExplorer day={a.day} rows={a.rows} query={q}/>'+s[j:]
        p.write_text(s)
    from presentation import apply
    apply(dest,replace_once)
    # No private API, models, saved-records export, or raw private projections are added.
    assert not (dest/"src/app/api/research").exists()
    assert not (dest/"src/app/research-preview/models").exists()
    assert not (dest/"bettor-lab").exists()
    files={str(p.relative_to(dest)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(dest.rglob("*")) if p.is_file()}
    return {"mode":"unified-dev","files":len(files),"sha256":hashlib.sha256(json.dumps(files,sort_keys=True,separators=(",",":")).encode()).hexdigest()}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("destination",type=Path);print(json.dumps(unified(p.parse_args().destination)))
