// Synthetic central thresholds. No bookmaker price or actual historical market assertion.
const median=values=>{const a=[...values].sort((x,y)=>x-y),i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;};
export const ADAPTIVE_METHOD=Object.freeze({seasonWeight:.6,recentWeight:.4,minutesRatioMin:.85,minutesRatioMax:1.15,rounding:'floor(center)+0.5, nonnegative',opponentAdjustment:'none; independent historical team-defense evidence unavailable'});
export function adaptiveLine(season,recent,metric){
 if(season.length<15||recent.length!==10||!season.every(r=>Number.isSafeInteger(r.metrics?.[metric])&&r.metrics[metric]>=0&&Number.isFinite(r.workload)&&r.workload>0)||!recent.every(r=>Number.isSafeInteger(r.metrics?.[metric])&&r.metrics[metric]>=0&&Number.isFinite(r.workload)&&r.workload>0))throw Error('insufficient prior evidence for adaptive threshold');
 const seasonMedian=median(season.map(r=>r.metrics[metric])),recentMedian=median(recent.map(r=>r.metrics[metric]));
 const seasonMinutesMedian=median(season.map(r=>r.workload)),recentMinutesMedian=median(recent.map(r=>r.workload));
 const minutesRatio=Math.min(ADAPTIVE_METHOD.minutesRatioMax,Math.max(ADAPTIVE_METHOD.minutesRatioMin,recentMinutesMedian/seasonMinutesMedian));
 const center=.6*seasonMedian*minutesRatio+.4*recentMedian;
 return {line:Math.max(.5,Math.floor(center)+.5),seasonMedian,recentMedian,seasonMinutesMedian,recentMinutesMedian,minutesRatio,center};
}
