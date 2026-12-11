type ObjectMap = Record<string, unknown>;
export function objectMap(value: unknown): ObjectMap {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as ObjectMap : {};
}
export function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}
export function formatNumber(value: unknown): string {
  return finite(value) ? new Intl.NumberFormat("en-CA",{maximumFractionDigits:2}).format(value) : "—";
}
const labels: Record<string,string> = {
  pts:"Points",reb:"Rebounds",ast:"Assists",fg3m:"Three-pointers made",stl:"Steals",blk:"Blocks",
  passing_yards:"Passing yards",passing_tds:"Passing touchdowns",attempts:"Pass attempts",
  rushing_yards:"Rushing yards",carries:"Carries",receiving_yards:"Receiving yards",receptions:"Receptions",
  targets:"Targets",receiving_tds:"Receiving touchdowns",min:"Minutes",minutes:"Minutes",
  offensive_snaps:"Offensive snaps",fga:"Field goal attempts",fta:"Free throw attempts"
};
export function metricLabel(key:string): string {return labels[key]??key.replaceAll("_"," ");}
export function description(value:unknown): string {
  const m=objectMap(value), season=objectMap(m.season), recent=objectMap(m.last_five_appearances);
  if(!finite(season.n)||season.n===0||!finite(season.mean))return "No eligible observations for this statistic.";
  const summary=season.n+" eligible appearances, averaging "+formatNumber(season.mean)+".";
  if(!finite(recent.n)||!recent.n||!finite(recent.mean))return summary+" Recent sample unavailable.";
  return summary+" Recent "+recent.n+" valid observations averaged "+formatNumber(recent.mean)+". This describes past performance, not a forecast.";
}
export function researchState(value:string) {
  return ({descriptive_only:"Historical evidence",unmapped_identity:"Identity unresolved",unsupported_position:"Position unsupported",no_eligible_history:"No eligible history"} as Record<string,string>)[value]??"Unknown";
}
