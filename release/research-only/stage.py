"""Assemble exact research-only release source, without building or deploying."""
import argparse,hashlib,json,shutil
from pathlib import Path
REPO=Path(__file__).resolve().parents[2]
RELEASE=REPO/"release/research-only"
COMMON_LIBS=("researchPreview","researchPresentation","researchTrends","researchWorkspace","researchMarketCards","researchGameHistory","researchSelections")
COMMON_COMPONENTS=("AdvancedContext","Bookmarks","FeaturedMarkets","GameHistory","LineComparison","MarketCards","SelectionTracker","StatDistribution","PicksDock","MatchupBanner","DailyResearch")
def replace_once(text,old,new):
    if text.count(old)!=1:raise ValueError("Release transform anchor missing or ambiguous: "+old[:80])
    return text.replace(old,new,1)
def remove_section(text,start,end):
    if text.count(start)!=1:raise ValueError("Release section anchor missing or ambiguous")
    i=text.index(start);j=text.index(end,i)
    return text[:i]+text[j:]
def stage(dest,mode):
    if mode not in ("public","private"):raise ValueError("Unsupported release mode")
    dest=Path(dest)
    if dest.is_symlink() or not dest.is_dir() or any(dest.iterdir()):raise ValueError("Empty staging directory required")
    def copy(src,rel):
        if src.is_symlink() or not src.is_file() or src.stat().st_size>8*1024*1024:raise ValueError("Invalid source file "+str(src))
        target=dest/rel;target.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(src,target)
    def put(rel,text):
        target=dest/rel;target.parent.mkdir(parents=True,exist_ok=True);target.write_text(text)
    for name in ("package.json","package-lock.json","next.config.ts"):copy(RELEASE/name,name)
    for name in ("Dockerfile",".dockerignore","next-env.d.ts","tsconfig.json","postcss.config.mjs","tailwind.config.ts"):copy(REPO/name,name)
    copy(RELEASE/("public-layout.tsx" if mode=="public" else "layout.tsx"),"src/app/layout.tsx")
    copy(RELEASE/"page.tsx","src/app/page.tsx")
    copy(REPO/"src/app/globals.css","src/app/globals.css")
    for name in COMMON_LIBS+(("modelDiagnostics",) if mode=="private" else ()):
        copy(REPO/f"src/lib/{name}.ts",f"src/lib/{name}.ts")
    for name in COMMON_COMPONENTS+(("EvidenceSummary","ModelStatus","BettorLabDashboard","HistoricalDecisionExplorer") if mode=="private" else ()):
        copy(REPO/f"src/components/research/{name}.tsx",f"src/components/research/{name}.tsx")
    # No react-icons dependency in the minimal package; use the release-specific nav.
    nav=(RELEASE/"workspace-nav.tsx").read_text()
    if mode=="private":
        nav=replace_once(nav,"const showModels = false;","const showModels = true;")
    else:
        nav=replace_once(nav,"const showModels = false;\n","")
        nav=replace_once(nav,',...(showModels?[{name:"Model lab",href:"/research-preview/models"}]:[])',"")
    put("src/components/research/WorkspaceNav.tsx",nav)
    prefix="src/app/research-preview/"
    for rel in ("layout.tsx","page.tsx","prices/page.tsx","today/page.tsx"):
        copy(REPO/(prefix+rel),prefix+rel)
    if mode=="private":
        for rel in ("models/page.tsx","saved/page.tsx","bettor-lab/page.tsx","bettor-lab/retrospective/page.tsx","bettor-lab/shadow/page.tsx"):copy(REPO/(prefix+rel),prefix+rel)
        route="src/app/api/research/v1/[[...path]]/route.ts"
        copy(REPO/route,route)
    else:
        copy(RELEASE/"public-saved.tsx",prefix+"saved/page.tsx")
        p=dest/(prefix+"page.tsx");s=p.read_text()
        s=replace_once(s,"Private staging · descriptive research","Descriptive research")
        s=replace_once(s,"The private evidence export is missing or invalid.","The research export is missing or invalid.")
        s=replace_once(s,'<Link href="/research-preview/models" className="rounded-lg border border-slate-600 px-4 py-2.5 text-sm font-semibold hover:bg-slate-800">Model performance</Link>',"")
        put(prefix+"page.tsx",s)
        p=dest/(prefix+"prices/page.tsx");s=p.read_text()
        for imp in ('import EvidenceSummary from "@/components/research/EvidenceSummary";\n','import ModelStatus from "@/components/research/ModelStatus";\n'):
            s=replace_once(s,imp,"")
        s=replace_once(s,' let summary:Record<string,unknown>={};\n',"")
        s=replace_once(s,' let contextHash="";\n',"")
        s=replace_once(s,'contextHash=createHash("sha256").update(raw).digest("hex");',"")
        s=remove_section(s,' try{const path=join(dirname(process.env.SPORTS_RESEARCH_PROJECTION!),"ai-summary.json");',' const playerContexts=')
        s=remove_section(s,' <div className="space-y-2"><ModelStatus',' <details open={!!filter')
        s=remove_section(s,' {typeof summary.analysis===',' <details className="mt-4"><summary className="cursor-pointer font-semibold text-sm">Matchup research')
        start=' <details className="mt-4"><summary className="cursor-pointer font-semibold text-sm">{chosen?"Raw captured prices'
        if s.count(start)!=1:raise ValueError("Unexpected raw prices section")
        i=s.index(start);j=s.index('</details></section>}',i)
        s=s[:i]+s[j+len('</details>'):]
        s=replace_once(s,"Private research snapshot from PropLine.","Research snapshot from PropLine.")
        put(prefix+"prices/page.tsx",s)
        # No raw quote record-ID UI in the public variant.
        path="src/components/research/MarketCards.tsx";s=(dest/path).read_text()
        s=replace_once(s,'<details className="mt-1"><summary className="cursor-pointer theme-muted">Research record ID</summary><code className="break-all select-all">{r.quote_id}</code></details>',"")
        put(path,s)
        forbidden=("ai-summary.json","model-status.json","selection-review.json","cp6-model-diagnostics.json","/research-preview/models","/research-preview/bettor-lab/shadow")
        for p in (dest/"src").rglob("*.tsx"):
            if any(x in p.read_text() for x in forbidden):raise ValueError("Unexpected private reference: "+str(p.relative_to(dest)))
        if (dest/"src/app/api").exists() or (dest/"src/app/research-preview/models").exists() or (dest/"src/app/research-preview/bettor-lab/shadow").exists():raise ValueError("Unexpected private route")
    (dest/"public").mkdir(exist_ok=True)
    files={str(p.relative_to(dest)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(dest.rglob("*")) if p.is_file()}
    return {"mode":mode,"files":len(files),"sha256":hashlib.sha256(json.dumps(files,sort_keys=True,separators=(",",":")).encode()).hexdigest()}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("destination",type=Path);p.add_argument("--mode",choices=("public","private"),default="public");a=p.parse_args()
    print(json.dumps(stage(a.destination,a.mode)))
