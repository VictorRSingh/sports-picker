import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseCoversProps} from "../src/lib/coversProps.ts";
const row=(name:string,over:string,under:string)=>`<div class="other-odds-row"><div class="other-odds-label"><img alt="${name}" src="/${name}.svg"></div><div class="other-over-odds"><a><div class="odds">${over}</div></a></div><div class="other-under-odds"><a><div class="odds">${under}</div></a></div></div>`;
const section=(rows:string)=>`<section id="3-pointers-made" class="covers-CoversPlayer-Prop-Event"><h2>3 Pointers Made Odds</h2><div class="covers-CoversPlayer-Prop-Card">${rows}</div></section>`;
test("main threshold distinct books; reject price-only and wrong-side rows; do not assume PROLINE+",()=>{
 const result=parseCoversProps(section(row("A","o1.5 -150","u1.5 +120")+row("B","o1.5 -155","u1.5 +125")+row("C","o1.5 -160","u1.5 +130")+row("D","o2.5 +100","u2.5 -120")+row("A","o1.5 -150","u1.5 +120")+row("Bad","-110","+110")+row("Wrong","u1.5 -150","o1.5 +120")+`<div class="other-odds-row"><div class="other-odds-label">Average</div><div class="other-over-odds"><a>o1.5 -150</a></div></div>`));
 assert.equal(result.markets[0].props.length,4);
 assert.deepEqual(result.mainLines.map(x=>[x.line,x.bookCount,x.totalBooks]),[["1.5",3,4]]);
 assert.equal(result.prolinePlusListed,false);
});
test("explicit PROLINE+ only; no ambiguous consensus",()=>{
 const result=parseCoversProps(section(row("PROLINE+","o1.5 -110","u1.5 +100")+row("Proline","o2.5 -110","u2.5 +100")));
 assert.equal(result.prolinePlusListed,true);assert.equal(result.mainLines.length,0);
 assert.equal(parseCoversProps(section(row("Proline","o1.5 -110","u1.5 +100"))).prolinePlusListed,false);
});
test("live sample only when supplied",()=>{
 const file=process.env.COVERS_SAMPLE;if(!file)return;
 const r=parseCoversProps(readFileSync(file,"utf8"));const line=r.mainLines.find(x=>x.marketId==="3-pointers-made");
 assert.equal(line?.line,"1.5");assert.equal(r.prolinePlusListed,false);assert.ok(r.event.gameDate);
 console.log(JSON.stringify({event:r.event,marketCount:r.markets.length,threes:line,books:r.markets.find(m=>m.market==="3 Pointers Made Odds")?.props.map(p=>p.sportsbook.name)}));
});
