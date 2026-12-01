import test from 'node:test';
import assert from 'node:assert/strict';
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
