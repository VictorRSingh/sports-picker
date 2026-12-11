"""CP2–4 follow-up: dependency-free gradient boosted stumps and broader NFL history.
Read-only saved data, retrospective synthetic targets only, no public forecasts.
"""
import collections,datetime,hashlib,json,math,random,statistics
from calibrated_training import (CACHE,TASKS,SPLITS,FEATURES,load,partition,number,mean,
    sigmoid,logit,eligible,make_examples,fit,predict)
from research_backtest import scores
from evidence_ledger import catalog
from propline_sync import save

MODEL="chronological-boosted-v2"
STEPS=40
BINS=12
LR=.08
RIDGE=5.
MIN_LEAF=40

def nfl_examples(rows,metric,opportunity,split):
    history=collections.defaultdict(lambda:collections.deque(maxlen=24))
    defense=collections.defaultdict(lambda:collections.deque(maxlen=10))
    days=collections.defaultdict(list);counts=collections.Counter();out=[]
    for r in rows:days[r["game_date"]].append(r)
    for day,group in sorted(days.items()):
        part=partition(day,split)
        if part=="outside":continue
        date=datetime.date.fromisoformat(day)
        pending=[];residuals=collections.defaultdict(list)
        duplicates=collections.Counter(r["player_id"] for r in group)
        for r in group:
            if duplicates[r["player_id"]]!=1:counts["duplicate_day"]+=1;continue
            if not eligible(r):counts["identity_or_participation"]+=1;continue
            target=r.get("forecast_target") is True
            v=None if target else r["metrics"].get(metric)
            # Negative yardage is a real observation; negative receptions are not.
            if not target and (not number(v) or v%1 or (metric=="receptions" and v<0)):
                counts["missing_metric"]+=1;continue
            key=(r["player_id"],r["team"]);opp=r.get("opponent");dkey=(r["season"],opp)
            prior=[x for x in history[key] if 0<(date-x[0]).days<=400]
            workload=r["metrics"].get(opportunity)
            if not target:pending.append((key,(date,v,workload,r["season"])))
            if len(prior)<5:counts[part+"_insufficient_history"]+=1;continue
            if sum(number(x[2]) and x[2]>=1 for x in prior[-5:])<3:
                counts[part+"_insufficient_opportunity"]+=1;continue
            vals=[x[1] for x in prior];recent=vals[-5:];spread=max(1,statistics.pstdev(vals))
            if opp and not target:residuals[(dkey,r["game_id"])].append(max(-3,min(3,(v-mean(vals))/spread)))
            if part=="warmup":continue
            line=math.floor(statistics.median(vals))+.5
            full=(sum(x>line for x in vals)+1)/(len(vals)+2)
            short=(sum(x>line for x in vals[-10:])+1)/(len(vals[-10:])+2)
            baseline=(full+short)/2
            w=[x[2] for x in prior[-5:] if number(x[2])];old=[x[2] for x in prior[-15:-5] if number(x[2])]
            dr=list(defense[dkey]) if opp else []
            rest=(date-prior[-1][0]).days
            x=[logit(baseline),short,(mean(vals)-line)/spread,(mean(recent)-line)/spread,math.log1p(spread),
               math.log1p(max(0,mean(w))),(mean(w)-mean(old))/max(1,mean(old)) if w and old else 0,
               sum(dr)/(len(dr)+10) if len(dr)>=5 else 0,float(len(dr)>=5),min(30,rest),math.log1p(len(vals))]
            out.append({"date":day,"game_id":r["game_id"],"partition":part,"outcome":None if target else int(v>line),"baseline":baseline,"features":x,**({"forecast_target":True,"player_id":r["player_id"],"team":r["team"],"line":line} if target else {})})
            counts[part+"_examples"]+=1
            if any(a[3]!=r["season"] for a in prior):counts[part+"_cross_season_history"]+=1
        for key,item in pending:history[key].append(item)
        for (key,gid),vals in sorted(residuals.items()):defense[key].append(mean(vals))
    return out,dict(counts)

def boosted_fit(train):
    from bisect import bisect_left
    if len(train)<200 or len({r["outcome"] for r in train})!=2:raise ValueError("insufficient train")
    columns=list(zip(*(r["features"] for r in train)))
    cuts=[];encoded=[]
    for col in columns:
        ordered=sorted(col)
        cut=sorted(set(ordered[len(ordered)*i//BINS] for i in range(1,BINS)))
        cut=[v for v in cut if ordered[0]<=v<ordered[-1]]
        cuts.append(cut);encoded.append([bisect_left(cut,v) for v in col])
    y=[r["outcome"] for r in train]
    intercept=logit((sum(y)+1)/(len(y)+2))
    logits=[intercept]*len(y);stumps=[]
    for _ in range(STEPS):
        probs=[sigmoid(v) for v in logits]
        grads=[a-b for a,b in zip(y,probs)];hess=[p*(1-p) for p in probs]
        totalg=sum(grads);totalh=sum(hess);best=None
        for j,code in enumerate(encoded):
            n=len(cuts[j])+1;g=[0.]*n;h=[0.]*n;c=[0]*n
            for b,d,e in zip(code,grads,hess):g[b]+=d;h[b]+=e;c[b]+=1
            lg=lh=0.;ln=0
            for k in range(n-1):
                lg+=g[k];lh+=h[k];ln+=c[k]
                if min(ln,len(y)-ln)<MIN_LEAF:continue
                rg=totalg-lg;rh=totalh-lh
                gain=lg*lg/(lh+RIDGE)+rg*rg/(rh+RIDGE)-totalg*totalg/(totalh+RIDGE)
                if best is None or gain>best[0]:best=(gain,j,k,lg/(lh+RIDGE),rg/(rh+RIDGE))
        if best is None or best[0]<=0:break
        _,j,k,l,r=best;l=LR*max(-3,min(3,l));r=LR*max(-3,min(3,r))
        stumps.append([j,cuts[j][k],l,r])
        logits=[v+(l if b<=k else r) for v,b in zip(logits,encoded[j])]
    return {"intercept":intercept,"stumps":stumps}

def boosted_predict(model,x):
    return sigmoid(model["intercept"]+sum(l if x[j]<=t else r for j,t,l,r in model["stumps"]))

def platt_fit(pairs):
    # Logistic recalibration with ridge toward the identity map.
    if len(pairs)<100 or len({y for _,y in pairs})<2:return None
    x=[logit(min(.999999,max(.000001,p))) for p,_ in pairs]
    a=0.;b=1.
    for _ in range(25):
        g0=-.02*a;g1=-.02*(b-1);h00=h11=.02;h01=0.
        for z,(_,y) in zip(x,pairs):
            p=sigmoid(a+b*z);e=y-p;w=p*(1-p)
            g0+=e/len(x);g1+=e*z/len(x);h00+=w/len(x);h01+=w*z/len(x);h11+=w*z*z/len(x)
        det=h00*h11-h01*h01
        if det<=0:break
        da=(g0*h11-g1*h01)/det;db=(g1*h00-g0*h01)/det
        a+=max(-1,min(1,da));b=max(0,min(4,b+max(-1,min(1,db))))
        if abs(da)+abs(db)<1e-6:break
    return [a,b]

def platt_predict(mapping,p):
    return sigmoid(mapping[0]+mapping[1]*logit(min(.999999,max(.000001,p))))

def clustered_interval(rows,iterations=500):
    # Event-clustered paired bootstrap; repeated players across events still dependent.
    groups=collections.defaultdict(lambda:[0.,0])
    for gid,y,baseline,candidate in rows:
        groups[gid][0]+=(baseline-y)**2-(candidate-y)**2;groups[gid][1]+=1
    values=list(groups.values())
    if len(values)<30:return None
    rng=random.Random(20261206);draws=[]
    for _ in range(iterations):
        sample=rng.choices(values,k=len(values))
        draws.append(sum(v[0] for v in sample)/sum(v[1] for v in sample))
    draws.sort()
    return {"low":draws[int(.025*iterations)],"high":draws[int(.975*iterations)],"events":len(values),"interpretation":"descriptive event-cluster bootstrap; repeated-player dependence remains"}

def evaluate_v2(examples,existing_logistic=None):
    train=[r for r in examples if r["partition"]=="train"]
    cal=[r for r in examples if r["partition"]=="calibration"]
    hold=[r for r in examples if r["partition"]=="holdout"]
    result={"train_n":len(train),"calibration_n":len(cal),"holdout_n":len(hold),"holdout_games":len({r["game_id"] for r in hold})}
    if len(train)<200 or min(len(cal),len(hold))<100 or len({r["outcome"] for r in train})!=2:return {**result,"status":"insufficient_samples"}
    groups=[{r["game_id"] for r in g} for g in (train,cal,hold)]
    if any(groups[i]&groups[j] for i,j in ((0,1),(0,2),(1,2))):raise ValueError("game leakage")
    lm=existing_logistic or fit(train)
    bm=boosted_fit(train)
    def raw(r):return {"baseline":r["baseline"],"logistic":predict(lm,r["features"]),"boosted":boosted_predict(bm,r["features"])}
    calraw=[(raw(r),r["outcome"]) for r in cal]
    maps={k:platt_fit([(p[k],y) for p,y in calraw]) for k in ("baseline","logistic","boosted")}
    pairs=collections.defaultdict(list);cluster=[]
    for r in hold:
        p=raw(r);y=r["outcome"]
        for k,v in p.items():
            pairs[k].append((v,y))
            if maps[k] is not None:pairs[k+"_platt"].append((platt_predict(maps[k],v),y))
        cluster.append((r["game_id"],y,p["baseline"],p["boosted"]))
    return {**result,"status":"retrospective_evaluated","scores":{k:scores(v) for k,v in pairs.items()},
            "boosted_vs_baseline_brier_improvement_interval":clustered_interval(cluster),
            "logistic_model":lm,"boosted_model":bm,"calibration_maps":maps}

def run():
    before=catalog()
    v1=json.loads((CACHE/"calibrated-training-v1.json").read_text())
    if v1.get("model")!="chronological-logistic-v1":raise ValueError("unexpected previous report")
    report={"model":MODEL,"created_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"features":FEATURES,
            "prediction_display_allowed":False,"leagues":{},"scope":"reused retrospective synthetic thresholds; conditional on observed participation; not prospective validation",
            "limitations":["NFL history/threshold definition changed; v1 and v2 NFL scores not directly comparable","Historical source revisions and current identity mapping not point-in-time archives","No pregame injury archive or actual sportsbook lines","Boosting uses shallow stumps and fixed parameters; no holdout tuning","Advanced PropLine stats excluded due to limited historical coverage","No production forecasts"]}
    for league,tasks in TASKS.items():
        rows=load(league);digest=hashlib.sha256(json.dumps(rows,sort_keys=True,separators=(",",":")).encode()).hexdigest()
        prev=v1["leagues"][league]
        same=prev["input_sha256"]==digest and tuple(prev["split_dates"])==SPLITS[league] and tuple(v1["features"])==FEATURES
        group={"input_rows":len(rows),"input_sha256":digest,"split_dates":SPLITS[league],"tasks":{}}
        for metric,opp in tasks.items():
            examples,counts=(nfl_examples if league=="NFL" else make_examples)(rows,metric,opp,SPLITS[league])
            old=prev["tasks"][metric]
            # Reuse NBA coefficients only if inputs and exact partition counts match.
            reusable=league=="NBA" and same and all(sum(r["partition"]==part for r in examples)==old.get(part+"_n") for part in ("train","calibration","holdout"))
            r=evaluate_v2(examples,old.get("model") if reusable else None)
            r.update(counts=counts,v1_holdout_n=old["holdout_n"],reused_v1_logistic=bool(reusable))
            group["tasks"][metric]=r
            print(league,metric,r["status"],"holdout",r["holdout_n"],"previous",old["holdout_n"],{k:round(v["brier"],5) for k,v in r.get("scores",{}).items()},flush=True)
        report["leagues"][league]=group
    if before!=catalog():raise ValueError("source catalog changed; rerun")
    save(CACHE/"calibrated-training-v2.json",report)
    return report
if __name__=="__main__":run()
