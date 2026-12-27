import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {createHash} from 'node:crypto';import {PublicKey} from '@solana/web3.js';
import {verifyBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';
import {publicTokenObservation} from '../lib/tokenInvestigationStore.mjs';
import {practicalAssessmentV2} from '../lib/practicalScoringV2.mjs';
import {traderFindings} from '../lib/traderRiskExplanations.mjs';
import {assessmentDisplay} from '../lib/evidenceHudPresentation.mjs';
const mint='98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump',tx=JSON.parse(fs.readFileSync(new URL('./fixtures/creator-launch-447328096.json',import.meta.url))).transaction,proof=verifyBoundedCreatorOrigin(tx,mint),now=Date.now(),at=new Date(now).toISOString(),other=new PublicKey(createHash('sha256').update('other-origin-role').digest()).toBase58();
function input(){
 const investigation=publicTokenObservation({version:1,mint,status:'investigation_completed',observedAt:at,historicalEvidenceProvenance:{decoderVersion:'creator-token-history-v2-balance-mint-binding',source:'admitted_finalized_rpc',immutableReceiptsRevalidated:true},creator:{creator:proof.creator,status:'evidence_available',attribution:structuredClone(proof),events:[],behaviourV2:{signatures:[proof.creationSignature],processedHistoricalSignatures:1}},transactionCache:[{...structuredClone(tx),meta:{...structuredClone(tx.meta),logMessages:[]}}]},now);
 return {now,result:{mint,supplyRaw:'1000',contextSlot:tx.slot+100},workerEvidence:{version:'1.1',mint,investigation},currentCreator:{version:2,mint,status:'verified_current_wallet',creator:proof.creator,rawBalance:'100',slot:tx.slot+100,observedAt:at,attribution:structuredClone(proof)}};
}
for(const [name,mutate]of [
 ['different creator',i=>{i.currentCreator.creator=other;i.currentCreator.attribution.creator=other;}],
 ['same creator different immutable origin signature',i=>i.currentCreator.attribution.creationSignature='5'.repeat(88)],
 ['same creator different immutable origin slot',i=>i.currentCreator.attribution.creationSlot++],
 ['explicit current attribution conflict',i=>i.currentCreator.status='attribution_conflict']
])test('quarantined '+name+' cannot produce Creator scoring or evidence coverage',()=>{
 const i=input();mutate(i);const before=structuredClone(i),a=practicalAssessmentV2(i),c=a.scores.creator_intelligence;
 assert.equal(a.sharedEvidenceRegistry.creator,null);assert.ok(a.sharedEvidenceRegistry.conflicts.some(r=>r.reason==='conflicting_creator_origin_roles'));
 assert.equal(c.riskScore,0);assert.equal(c.coveragePct,0);assert.equal(c.metrics.creator,null);assert.equal(c.metrics.currentWalletRaw,undefined);assert.equal(c.metrics.verifiedSalesRaw,undefined);assert.ok(c.components.every(r=>r.complete===false));
 assert.ok(c.flags.some(f=>f.id==='conflicting_creator_origin_evidence'&&f.unresolved===true));assert.equal(assessmentDisplay(a,'creator_intelligence').assessed,false);assert.equal(a.maturity.basis,null);
 const finding=traderFindings(a,'creator_intelligence').find(f=>f.id==='conflicting_creator_origin_evidence');assert.equal(finding.unresolved,true);assert.equal(finding.category,'Unresolved evidence');assert.equal(finding.contribution,0);
 assert.deepEqual(i,before,'source observations and contradictory evidence remain intact');
});
test('reviewed attribution metadata cannot override a shared immutable origin conflict',()=>{const i=input();i.currentCreator.attribution.creationSlot++;i.creatorEvidence={mint,status:'VERIFIED',independentlyReviewed:true,creator:proof.creator};const c=practicalAssessmentV2(i).scores.creator_intelligence;assert.equal(c.coveragePct,0);assert.equal(c.metrics.creator,null);});
test('matching verified origin retains existing creator score and fixed weights',()=>{const i=input(),a=practicalAssessmentV2(i),c=a.scores.creator_intelligence;assert.equal(a.sharedEvidenceRegistry.creator.authority,proof.creator);assert.equal(c.metrics.creator,proof.creator);assert.equal(c.metrics.currentWalletRaw,'100');assert.equal(c.riskScore,26.67);assert.equal(c.coveragePct,60);assert.deepEqual(a.weights,{token_security:.15,holder_intelligence:.30,liquidity_quality_safety:.35,creator_intelligence:.20});assert.equal(c.flags.some(f=>f.id==='conflicting_creator_origin_evidence'),false);});
test('verified zero holdings retain assessed current balance while unknown creator stays unassessed',()=>{const i=input();i.currentCreator.rawBalance='0';const c=practicalAssessmentV2(i).scores.creator_intelligence;assert.equal(c.riskScore,0);assert.equal(c.coveragePct,60);assert.equal(c.metrics.currentWalletRaw,'0');const u=practicalAssessmentV2({now,result:{mint}}).scores.creator_intelligence;assert.equal(u.riskScore,0);assert.equal(u.coveragePct,0);assert.equal(u.metrics.creator,null);});

test('quarantined origin retains escrow source evidence without relabelling it as selected creator history',()=>{
 const i=input();i.workerEvidence.investigation.jupiterLockAllocations=[{version:1,mint,protocol:'JupiterLock',source:{repository:'jup-ag/lock-sdk',commit:'e8a407a08cdc8ba276150ce665e67b599bfa947e',path:'src/locker/idl.ts',idlVersion:'0.4.0'},creator:proof.creator,escrow:other,tokenAccount:'So11111111111111111111111111111111111111112',historicalDepositedRaw:'100',observedWithdrawnRaw:'0',creationProofs:[{signature:proof.creationSignature,instructionIndex:0,innerInstructionIndex:0,slot:proof.creationSlot,timestamp:proof.creationTime,amountRaw:'100'}],withdrawalProofs:[]}];
 assert.equal(practicalAssessmentV2(i).scores.creator_intelligence.metrics.historicalJupiterLockAllocations.length,1);
 i.currentCreator.attribution.creationSlot++;const before=structuredClone(i),a=practicalAssessmentV2(i),c=a.scores.creator_intelligence;
 assert.deepEqual(c.metrics.historicalJupiterLockAllocations,[]);assert.equal(c.flags.some(f=>f.id==='historical_jupiter_lock_allocations'),false);assert.deepEqual(i,before);
 const saved=practicalAssessmentV2(JSON.parse(JSON.stringify(i)));assert.equal(saved.scores.creator_intelligence.coveragePct,0);assert.equal(saved.scores.creator_intelligence.flags.filter(f=>f.id==='conflicting_creator_origin_evidence').length,1);
});

test('receipt incompatibility withholds attribution without alleging a verified identity dispute',()=>{
 const i=input();
 i.workerEvidence.investigation={mint,status:'investigation_completed',creator:{status:'attribution_conflict',reason:'conflicting_full_receipt_variants'}};
 const a=practicalAssessmentV2(i),f=traderFindings(a,'creator_intelligence');
 assert.equal(a.scores.creator_intelligence.coveragePct,0);
 assert.equal(assessmentDisplay(a,'creator_intelligence').score,null);
 assert.equal(f.find(x=>x.id==='creator_receipt_mismatch')?.unresolved,true);
 assert.ok(!f.some(x=>x.id==='conflicting_creator_origin_evidence'));
});
