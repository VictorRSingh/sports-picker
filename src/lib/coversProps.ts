import * as cheerio from "cheerio";
import type { PlayerProps } from "../types/PlayerProps";

const blank=()=>({line:"",odd:""});
const tidy=(s:string)=>s.replace(/\s+/g," ").trim();
const key=(s:string)=>s.toLowerCase().replace(/[^a-z0-9+]/g,"");
const aliases:Record<string,string>={"olgproline+":"prolineplus","olgprolineplus":"prolineplus","proline+":"prolineplus","prolineplus":"prolineplus","draftkings":"draftkings","caesarsodds":"caesars","thescorebet":"thescorebet"};
const bookKey=(s:string)=>aliases[key(s)]??key(s);
function parseQuote(raw:string,side:"over"|"under"){
 const text=tidy(raw).replace(/−/g,"-");
 const m=text.match(/^(over|under|o|u)\s*(\d+(?:\.\d+)?)\s*([+-]\d{3,5}|EVEN)$/i);
 if(!m||m[1].toLowerCase()[0]!==side[0]||!Number.isFinite(Number(m[2])))return blank();
 const odd=m[3].toUpperCase()==="EVEN"?"+100":m[3];
 if(Math.abs(Number(odd))<100)return blank();
 return {line:String(Number(m[2])),odd};
}
export function parseCoversProps(html:string){
 const $=cheerio.load(html),markets:PlayerProps[]=[];
 const mainLines:Array<{market:string;marketId:string;line:string;bookCount:number;totalBooks:number;prolinePlusListed:boolean}>=[];
 const matchup=$(".covers-CoversPlayerProps-Matchup").first();
 const gameDate=tidy(matchup.find(".nextGame-date").text());
 const gameTime=tidy(matchup.find(".nextGame-time").text());
 const teams=matchup.find(".nextGame-team").map((_,el)=>tidy($(el).text())).get();
 const lastUpdated=tidy(matchup.text()).match(/Odds last updated\s*(.*)$/i)?.[1]??null;
 const eventPath=matchup.find(".covers-CoversNextMatchup a").first().attr("href")??null;
 $(".covers-CoversPlayer-Prop-Event").each((_,section)=>{
  const market=tidy($(section).find("h2").first().text()),marketId=$(section).attr("id")??"";
  if(!market)return;
  const props:PlayerProps["props"]=[];
  const seen=new Set<string>();
  $(section).find(".covers-CoversPlayer-Prop-Card .other-odds-row").each((_,row)=>{
   const label=$(row).find(".other-odds-label").first(),image=label.find("img").first();
   // Never treat the aggregate best-price row (different books on each side) as a book.
   const name=tidy(image.attr("alt")??label.find(".sr-only").first().text());
   if(!name||!image.length)return;
   const imageUrl=image.attr("src")??"",book=bookKey(name);
   const read=(side:"over"|"under")=>{
    const a=$(row).find(".other-"+side+"-odds a").first();
    const odds=a.find(".odds").first();
    return parseQuote(odds.length?odds.text():a.text(),side);
   };
   const over=read("over"),under=read("under");
   if(!over.line&&!under.line)return;
   const signature=JSON.stringify([book,over,under]);if(seen.has(signature))return;seen.add(signature);
   props.push({sportsbook:{name,imageUrl},over,under});
  });
  if(!props.length)return;
  markets.push({market,props});
  const counts=new Map<string,Set<string>>(),all=new Set<string>(),perBook=new Map<string,Set<string>>();
  for(const p of props){
   const book=bookKey(p.sportsbook.name);all.add(book);
   // One vote per book and line. Disagreeing sides are not a two-sided market.
   const line=p.over.line&&p.under.line&&p.over.line!==p.under.line?null:p.over.line||p.under.line;
   if(!line)continue;
   const lines=perBook.get(book)??new Set<string>();lines.add(line);perBook.set(book,lines);
  }
  for(const [book,lines] of perBook){if(lines.size!==1)continue;const line=[...lines][0];const books=counts.get(line)??new Set<string>();books.add(book);counts.set(line,books);}
  const ranked=[...counts].sort((a,b)=>b[1].size-a[1].size||Number(a[0])-Number(b[0]));
  // Require a strict majority from at least three distinct books; no ties or invented thresholds.
  if(ranked[0]&&ranked[0][1].size>=3&&ranked[0][1].size>all.size/2)
   mainLines.push({market,marketId,line:ranked[0][0],bookCount:ranked[0][1].size,totalBooks:all.size,prolinePlusListed:props.some(p=>bookKey(p.sportsbook.name)==="prolineplus"&&(p.over.line===ranked[0][0]||p.under.line===ranked[0][0]))});
 });
 const prolinePlusListed=markets.some(m=>m.props.some(p=>bookKey(p.sportsbook.name)==="prolineplus"));
 return {markets,mainLines,prolinePlusListed,event:{gameDate,gameTime,teams,eventPath,lastUpdated}};
}
