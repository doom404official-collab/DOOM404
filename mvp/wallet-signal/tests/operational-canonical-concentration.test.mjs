import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptDashboardEvidence} from '../lib/glitchDashboardEvidenceV11.mjs';
import {practicalAssessmentV2} from '../lib/practicalScoringV2.mjs';
const mint='98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump',other='So11111111111111111111111111111111111111112',now=Date.parse('2026-11-29T12:00:00Z');
const canonicalHolder={mint,schemaVersion:2,snapshotId:'0596510d6dc07e1dce934fba0dcf96a5594b38807383bd6d829d9d6fe441177b',holderSetHash:'77f749040d291e057c546d1f4872f4de9432bdda4be512a0dc94bda14bc20daa',contextSlots:{inventory:474029636},status:'canonical_observation',top20SharePct:24.5379,largestHolderSharePct:2.1151,observedAt:new Date(now).toISOString(),atomic:false,scoreEligible:false,historyComplete:false,eligibleHolderCount:20};
// The previous test granted a fixed historical snapshot35 points of coverage.
// The server explicitly marks this non-atomic evidence observation-only.
for(const [name,token,snapshot] of [['known',mint,canonicalHolder],['unrelated',other,{...canonicalHolder,mint:other,snapshotId:'a'.repeat(64),holderSetHash:'b'.repeat(64),contextSlots:{inventory:500}}]])test(name+' historical canonical observation remains visible without scoring promotion',()=>{
 const input={result:{mint:token},workerEvidence:{version:'1.1',mint:token,canonicalHolder:snapshot},now};const r=adaptDashboardEvidence(input),p=practicalAssessmentV2(input);
 assert.equal(r.top20,undefined);assert.equal(r.scores.holder_intelligence.components[0].points,null);assert.equal(r.scores.holder_intelligence.coveragePct,0);assert.deepEqual(r.canonicalHolderObservation,snapshot);
 assert.equal(p.scores.holder_intelligence.coveragePct,0);assert.equal(p.scores.holder_intelligence.riskScore,0);assert.equal(p.scores.holder_intelligence.metrics.top20Pct,null);
});
test('foreign canonical observation never crosses token scope',()=>{const r=adaptDashboardEvidence({result:{mint:other},workerEvidence:{version:'1.1',mint:other,canonicalHolder},now});assert.equal(r.canonicalHolderObservation,null);assert.equal(r.top20,undefined);});
for(const token of [mint,other])test('current atomic sample drives scoring independently of historical identity for '+token,()=>{
 const sample={version:2,atomicSubset:true,contextSlots:{mint:600,sampledAccounts:600},observedAt:new Date(now).toISOString(),eligibleWallets:1,wallets:[{wallet:'current-wallet',amountRaw:'20'}],supplyRaw:'100',observedSharePct:20,largestSharePct:20,rankingComplete:false};const input={result:{mint:token},concentration:{mint:token,sampledWalletObservation:sample},workerEvidence:{version:'1.1',mint:token,canonicalHolder:{...canonicalHolder,mint:token,top20SharePct:99,largestHolderSharePct:99}},now};const p=practicalAssessmentV2(input);assert.equal(p.scores.holder_intelligence.metrics.top20Pct,20);assert.equal(p.scores.holder_intelligence.components[0].riskPoints,70);assert.equal(p.scores.holder_intelligence.coveragePct,3.5);
 input.concentration.mint=token===mint?other:mint;assert.equal(practicalAssessmentV2(input).scores.holder_intelligence.coveragePct,0);input.concentration.mint=token;sample.observedAt=new Date(now-86400000).toISOString();assert.equal(practicalAssessmentV2(input).scores.holder_intelligence.coveragePct,0);
});

test('caller-supplied canonical eligibility flags cannot authorize scoring',()=>{const input={result:{mint},workerEvidence:{version:'1.1',mint,canonicalHolder:{...canonicalHolder,atomic:true,scoreEligible:true,top20SharePct:99,largestHolderSharePct:99}},now};assert.equal(practicalAssessmentV2(input).scores.holder_intelligence.coveragePct,0);assert.equal(adaptDashboardEvidence(input).scores.holder_intelligence.coveragePct,0);});
