import {finite,objectMap,formatNumber} from "./researchPresentation";
export type WindowSummary={label:string;n:number|null;mean:number|null};
export function windows(value:unknown):WindowSummary[]{
  const metric=objectMap(value);
  return [["Season","season"],["Prior 10","preceding_ten_appearances"],["Recent 5","last_five_appearances"]].map(([label,key])=>{
    const s=objectMap(metric[key]);
    const n=finite(s.n)&&Number.isInteger(s.n)&&s.n>=0?s.n:null;
    return {label,n,mean:n&&finite(s.mean)?s.mean:null};
  });
}
export function trend(value:unknown):string {
  const [,prior,recent]=windows(value);
  if(prior.n===null||recent.n===null||prior.n<3||recent.n<3||prior.mean===null||recent.mean===null)return "Not enough observations to compare recent and prior windows.";
  const delta=Number((recent.mean-prior.mean).toFixed(2));
  return delta===0?"Recent and prior averages are unchanged at displayed precision.":`Recent average is ${formatNumber(Math.abs(delta))} ${delta>0?"higher":"lower"} than the prior window. Historical difference only.`;
}
