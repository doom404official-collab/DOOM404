import test from 'node:test';import assert from 'node:assert/strict';
import {nextDashboardEvidenceDeadline as next} from '../lib/dashboardEvidenceDeadline.mjs';
import {isFreshEvidence} from '../lib/evidenceFreshnessV1.mjs';
const now=Date.parse('2026-11-29T12:00:00Z'),at=new Date(now).toISOString();
test('same inclusive TTL boundary as scoring, then next independent deadline',()=>{const input={result:{observedAt:at},concentration:{sampledWalletObservation:{observedAt:at}}};assert.equal(next(input,now),now+60001);assert.equal(isFreshEvidence(at,'holder_distribution',now+60000),true);assert.equal(isFreshEvidence(at,'holder_distribution',next(input,now)),false);assert.equal(next(input,now+60001),now+300001);});
test('all typed current score inputs schedule sixty-second expiry',()=>{for(const input of [{currentCreator:{observedAt:at}},{currentLiquidity:{observedAt:at}},{liquidity:{observedAt:at}},{workerEvidence:{holderRelationships:{observedAt:at}}},{workerEvidence:{creator:{behaviourV2:{currentWallet:{observedAt:at}}}}},{workerEvidence:{liquidity:{currentScoringV2:{observedAt:at}}}},{workerEvidence:{investigation:{materialAllocationEvidence:{allocations:[{controlEvidence:{observedAt:at}}]}}}}])assert.equal(next(input,now),now+60001);});
test('authority five-minute and adapter one-hour clocks remain distinct',()=>{for(const x of ['result','extensions'])assert.equal(next({[x]:{observedAt:at}},now),now+300001);assert.equal(next({workerEvidence:{liquidity:{reserveObservation:{observedAt:at}}}},now),now+3600001);});
test('invalid, future, expired and immutable timestamps do not schedule',()=>{assert.equal(next({result:{observedAt:'bad'},currentCreator:{observedAt:new Date(now+1).toISOString()},workerEvidence:{creator:{events:[{observedAt:at}]}}},now),null);assert.equal(next({currentCreator:{observedAt:at}},now+60001),null);assert.equal(next({},now),null);});
test('earliest nested control expires independently; malformed cycles terminate',()=>{const control={observedAt:new Date(now-1000).toISOString()};control.self=control;assert.equal(next({currentCreator:{observedAt:at},workerEvidence:{investigation:{materialAllocationEvidence:control}}},now),now+59001);});

test('PostgREST microsecond and offset timestamps align with Date.parse consumers',()=>{
 for(const value of ['2026-11-29T12:00:00.000129+00:00','2026-11-29T13:00:00+01:00']){
 assert.equal(next({workerEvidence:{creator:{updatedAt:value}}},now),Date.parse(value)+3600001);
 assert.equal(next({currentCreator:{observedAt:value}},now),Date.parse(value)+60001);
 }
});
test('Jupiter current balance and upgrade header have independent sixty-second deadlines',()=>{
 const input={workerEvidence:{investigation:{jupiterLockAllocations:[{currentObservation:{observedAt:at},upgradeControl:{observedAt:new Date(now-2000).toISOString()}}]}}};
 assert.equal(next(input,now),now+58001);assert.equal(next(input,now+58001),now+60001);
});
