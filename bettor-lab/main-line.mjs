// Private paper research; these are reference market lines, NOT verified OLG quotes.
export const MAIN_LINE_POLICY='reference-main-line-v1';
const group=c=>JSON.stringify([c.eventId,c.playerId,c.metric]);
export function selectMainLines(candidates,marketQuotes){
 const groups=new Map();
 for(const c of candidates){
  const k=group(c);let g=groups.get(k);if(!g){g={books:new Map(),lines:new Set()};groups.set(k,g);}
  if(g.lines.has(c.line))continue;g.lines.add(c.line);
  for(const [book,pair] of marketQuotes.get(JSON.stringify([c.eventId,c.playerId,c.metric,c.line]))??[]){
   if(!pair.over||!pair.under)continue;
   const over=1/pair.over.odds,under=1/pair.under.odds,total=over+under;
   if(!Number.isFinite(total)||total<.97||total>1.30)continue;
   const gap=Math.abs(over-under)/total;
   const choices=g.books.get(book)??[];choices.push({line:c.line,gap});g.books.set(book,choices);
  }
 }
 const main=new Map(),details={groups:groups.size,confirmed:0,ambiguous:0,excluded:0};
 for(const [k,g] of groups){
  const votes=new Map();let total=0;
  for(const [book,choices] of g.books){
   choices.sort((a,b)=>a.gap-b.gap||a.line-b.line);
   // Choose the most balanced two-sided price, excluding ties and highly skewed alternates.
   if(choices[0].gap>.24||(choices[1]&&choices[1].gap-choices[0].gap<.015))continue;
   const line=choices[0].line,books=votes.get(line)??[];books.push(book);votes.set(line,books);total++;
  }
  const ranked=[...votes].sort((a,b)=>b[1].length-a[1].length||a[0]-b[0]);
  // Need at least three independent books, with majority of ALL paired books, not just decisive ones.
  if(ranked[0]&&ranked[0][1].length>=3&&ranked[0][1].length>g.books.size/2){
   const [line,books]=ranked[0];main.set(k,{line,bookCount:books.length,totalBooks:g.books.size,books:books.sort(),method:MAIN_LINE_POLICY});details.confirmed++;
  }else details.ambiguous++;
 }
 const filtered=candidates.flatMap(c=>{const m=main.get(group(c));return m&&m.line===c.line?[{...c,evidence:{...c.evidence,mainLine:m}}]:[]});
 details.excluded=candidates.length-filtered.length;
 return {candidates:filtered,diagnostics:details,main};
}
