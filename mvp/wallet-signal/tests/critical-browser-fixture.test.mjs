import test from 'node:test';
import assert from 'node:assert/strict';
import {criticalHolderReplay,referenceMint} from './fixtures/ui-assessment-replay.mjs';
import {practicalAssessmentV2} from '../lib/practicalScoringV2.mjs';
import {traderFindings} from '../lib/traderRiskExplanations.mjs';
for(const mint of [referenceMint,'So11111111111111111111111111111111111111112'])test('saved-report critical fixture supplies current mint-bound raw evidence for '+mint,()=>{
 const props=criticalHolderReplay(mint),sample=props.concentration.sampledWalletObservation;
 assert.equal(props.concentration.mint,mint);assert.equal(sample.atomicSubset,true);assert.equal(sample.contextSlots.mint,sample.contextSlots.sampledAccounts);assert.equal(sample.wallets.length,20);
 assert.equal(sample.wallets.reduce((n,h)=>n+BigInt(h.amountRaw),0n),608900n);assert.equal(sample.supplyRaw,'1000000');assert.equal(sample.observedSharePct,60.89);assert.equal(sample.largestSharePct,49.23);
 assert.deepEqual(props.workerEvidence.holderRelationships.sampleWallets,sample.wallets);assert.equal(props.workerEvidence.holderRelationships.supplyRaw,sample.supplyRaw);
 // Browser critical-active state begins before the other evidence arrives.
 const assessment=practicalAssessmentV2({result:props.result,concentration:props.concentration,workerEvidence:props.workerEvidence});
 assert.equal(assessment.scores.holder_intelligence.metrics.top20Pct,60.89);assert.equal(assessment.scores.holder_intelligence.metrics.largestPct,49.23);
 const finding=traderFindings(assessment,'overall').find(f=>f.id==='high_holder_concentration');assert.equal(finding.severity,'critical');assert.equal(finding.indicators.length,2);
 const isolated=structuredClone(props);delete isolated.concentration;delete isolated.workerEvidence.holderRelationships;
 assert.equal(practicalAssessmentV2(isolated).scores.holder_intelligence.flags.some(f=>f.severity==='critical'),false);
});
