import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {continuationDecision,recordContinuation} from '../lib/progressiveContinuation.mjs';
const at=Date.parse('2026-12-01T00:00:00Z');
const obs=(token='p1')=>({mint:'mint',creator:{creator:'creator'},adaptiveCreator:{paginationRemaining:true,checkpoint:{mint:'mint',creator:'creator',historyComplete:false,targetAddress:'account',paginationToken:token}}});
const row=o=>({mint:'mint',status:'complete',updated_at:new Date(at).toISOString(),observation:o});
test('pending cursor requires cooldown',()=>{assert.equal(continuationDecision(row(obs()),at+59999).eligible,false);assert.equal(continuationDecision(row(obs()),at+60000).eligible,true);});
test('running or mismatched identity is not eligible',()=>{assert.equal(continuationDecision({...row(obs()),status:'running'},at+999999).eligible,false);const o=obs();o.adaptiveCreator.checkpoint.creator='other';assert.equal(continuationDecision(row(o),at+999999).eligible,false);});
test('stalled cursor backs off and stops',()=>{let o=obs();for(let i=1;i<=3;i++){const n=obs();n.progressiveContinuation=recordContinuation(o,n);assert.equal(n.progressiveContinuation.stalls,i);o=n;}assert.equal(continuationDecision(row(o),at+999999).reason,'stalled_retry_limit');});
test('advanced cursor resets stalls',()=>{const o=obs(),n=obs('p2');assert.equal(recordContinuation(o,n).stalls,0);});
test('exhausted history is not eligible',()=>{const o=obs();o.adaptiveCreator.paginationRemaining=false;assert.equal(recordContinuation(obs(),o).cursor,null);assert.equal(continuationDecision(row(o),at+999999).eligible,false);});

test('alternating cursors stop on first cycle',()=>{let a=obs('A'),b=obs('B');b.progressiveContinuation=recordContinuation(a,b);a=obs('A');a.progressiveContinuation=recordContinuation(b,a);assert.equal(continuationDecision(row(a),at+999999).reason,'cursor_cycle');});
test('unique cursor sequence cannot exceed cumulative ceiling',()=>{let o=obs('0');for(let i=1;i<=64;i++){const n=obs(String(i));n.progressiveContinuation=recordContinuation(o,n);o=n;}assert.equal(continuationDecision(row(o),at+999999).reason,'cumulative_pass_limit');});
test('cursor progress does not certify economic events',()=>{const s=recordContinuation(obs('A'),obs('B'));assert.equal(s.retrievalAdvanced,true);assert.equal(s.economicEvidenceProgress,'unverified');assert.match(s.cursor,/^[a-f0-9]{64}$/);});

const providerObs=(token,provider)=>{const o=obs(token);o.adaptiveCreator.checkpoint.historyProvider=provider;return o;};
const legacyDigest=token=>createHash('sha256').update(JSON.stringify(['account',token])).digest('hex');
test('equal opaque cursors from different providers are not the same cursor',()=>{
 const a=providerObs('A','primary'),b=providerObs('A','secondary');
 b.progressiveContinuation=recordContinuation(a,b);
 assert.equal(b.progressiveContinuation.cursorVersion,2);
 assert.equal(b.progressiveContinuation.cycle,false);
 assert.equal(b.progressiveContinuation.providerChanged,true);
 assert.equal(b.progressiveContinuation.retrievalAdvanced,false);
 assert.equal(b.progressiveContinuation.stalls,1);
 assert.equal(b.progressiveContinuation.visited.length,2);
 assert.equal(continuationDecision(row(b),at+120000).eligible,true);
});
test('legacy cross-provider cursor collision retains old evidence without declaring a cycle',()=>{
 const a=providerObs('C','primary'),b=providerObs('A','secondary');
 a.progressiveContinuation={passes:7,stalls:1,visited:['A','B','C'].map(legacyDigest),cycle:false};
 const original=structuredClone(a);b.progressiveContinuation=recordContinuation(a,b);
 assert.deepEqual(a,original);
 assert.deepEqual(b.progressiveContinuation.legacyVisited,a.progressiveContinuation.visited);
 assert.equal(b.progressiveContinuation.passes,8);
 assert.equal(b.progressiveContinuation.stalls,2);
 assert.equal(b.progressiveContinuation.cycle,false);
 assert.equal(b.progressiveContinuation.retrievalAdvanced,false);
});
test('legacy same-provider cycle and historical cycle failure remain enforced',()=>{
 const a=providerObs('C','primary');a.progressiveContinuation={passes:7,visited:['A','B','C'].map(legacyDigest),cycle:false};
 assert.equal(recordContinuation(a,providerObs('A','primary')).cycle,true);
 a.progressiveContinuation.cycle=true;
 assert.equal(recordContinuation(a,providerObs('A','secondary')).cycle,true);
});
test('secondary provider advances and detects its own first repeated cursor',()=>{
 const a=providerObs('A','primary'),b=providerObs('A','secondary');b.progressiveContinuation=recordContinuation(a,b);
 const c=providerObs('B','secondary');c.progressiveContinuation=recordContinuation(b,c);
 assert.equal(c.progressiveContinuation.retrievalAdvanced,true);
 assert.equal(c.progressiveContinuation.stalls,0);
 const repeated=providerObs('A','secondary');repeated.progressiveContinuation=recordContinuation(c,repeated);
 assert.equal(continuationDecision(row(repeated),at+999999).reason,'cursor_cycle');
});
test('provider switches do not reset the cumulative attempt ceiling',()=>{
 const a=providerObs('A','primary');a.progressiveContinuation={passes:63,stalls:0,visited:[],cycle:false};
 const b=providerObs('B','secondary');b.progressiveContinuation=recordContinuation(a,b);
 assert.equal(continuationDecision(row(b),at+999999).reason,'cumulative_pass_limit');
});
test('unknown cursor provider is not eligible and malformed legacy state is bounded',()=>{
 assert.equal(continuationDecision(row(providerObs('A','unknown')),at+999999).reason,'no_verified_pending_cursor');
 const a=obs('A');a.progressiveContinuation={cursorVersion:2,legacyVisited:{untrusted:true}};
 assert.deepEqual(recordContinuation(a,obs('B')).legacyVisited,[]);
});
test('interrupted verified work respects lease expiry and cooldown',()=>{
 const r={...row(obs()),status:'running',lease_until:new Date(at+120000).toISOString()};
 for(const elapsed of [90000,120000,179999])assert.equal(continuationDecision(r,at+elapsed).eligible,false);
 assert.equal(continuationDecision(r,at+180000).eligible,true);
 assert.equal(continuationDecision({...r,observation:null},at+180000).eligible,false);
});
