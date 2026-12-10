"""Descriptive injury-associated differences; no causal or predictive claims."""
import math, statistics

def valid(v):
    return type(v) in (int,float) and math.isfinite(v) and v>=0

def values(rows,metric):
    return [v for r in rows for v in [r.get("workload") if metric=="minutes" else r.get("metrics",{}).get(metric)] if valid(v)]

def contrast(played,injured):
    a,b=list(played),list(injured)
    if any(not valid(v) for v in a+b):raise ValueError("invalid observations")
    na,nb=len(a),len(b)
    ma=statistics.mean(a) if a else None
    mb=statistics.mean(b) if b else None
    delta=mb-ma if a and b else None
    result={"playedN":na,"injuryN":nb,"playedMean":ma,"injuryMean":mb,"difference":delta,"sampleGatePassed":min(na,nb)>=10,"approximateInterval":None}
    if result["sampleGatePassed"]:
        # Conservative t multiplier for at least 9 degrees of freedom.
        # Independence is an approximation; serial dependence and confounding remain.
        se=math.sqrt(statistics.variance(a)/na+statistics.variance(b)/nb)
        result["approximateInterval"]=[delta-2.263*se,delta+2.263*se] if se>0 else None
    return result

def evaluate(groups,season_groups,metric):
    def one(g,k):
        return contrast(values(g.get("observed",[]),k),values(g.get("explicit_injury",[]),k))
    result={}
    for k in dict.fromkeys((metric,"minutes","fga","fta")):
        pooled=one(groups,k)
        strata={str(s):one(g,k) for s,g in sorted(season_groups.items())}
        eligible=[v for v in strata.values() if v["sampleGatePassed"]]
        def sign(d):return (d>0)-(d<0)
        if len(eligible)<2:consistency="insufficient_season_samples"
        elif len({sign(v["difference"]) for v in eligible})==1:consistency="same_direction"
        else:consistency="mixed_direction"
        pooled["bySeason"]=strata
        pooled["seasonConsistency"]=consistency
        result[k]=pooled
    return {"version":"v3-injury-impact-v1","metrics":result,"scope":"unadjusted observational contrasts; interval assumes independent games, is approximate and uncorrected for multiple comparisons; no causal or predictive inference"}
