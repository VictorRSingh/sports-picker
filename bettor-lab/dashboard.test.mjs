import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const route=new URL('../src/app/research-preview/bettor-lab/page.tsx',import.meta.url);
const ui=new URL('../src/components/research/BettorLabDashboard.tsx',import.meta.url);
test('private simulation route requires both preview and desktop flags',async()=>{
 const source=await readFile(route,'utf8');
 assert.match(source,/SPORTS_RESEARCH_PRIVATE_PREVIEW!=="1"\|\|process\.env\.SPORTS_DESKTOP_RESEARCH!=="1"/);
 assert.match(source,/notFound\(\)/);
});
test('dashboard validates archive digests and only renders simulation labels',async()=>{
 const [server,component]=await Promise.all([readFile(route,'utf8'),readFile(ui,'utf8')]);
 assert.match(server,/createHash\("sha256"\)/);
 assert.match(server,/envelope\.digest!==digest\(envelope\.payload\)/);
 assert.match(server,/runDigest!==digest\(capture\.run\)/);
 assert.match(component,/simulation data/);
 assert.match(component,/Simulated result/);
 assert.match(component,/Unresolved/);
 assert.match(component,/Virtual ROI/);
 assert.match(component,/no sample or invented results/i);
 assert.doesNotMatch(component,/place bet|submit wager|real-money recommendation/i);
});

test('recovery archive has a separate private navigation cohort and explicit provenance',async()=>{
 const server=await readFile(route,'utf8');
 assert.ok(server.includes('cohort==="recovery"?join(morning,"recovery")'));
 assert.ok(server.includes('href="?cohort=recovery"'));
 assert.ok(server.includes('excludedFromMorningCohortResults!==true'));
 assert.ok(server.includes('Not verified PROLINE+'));
});
