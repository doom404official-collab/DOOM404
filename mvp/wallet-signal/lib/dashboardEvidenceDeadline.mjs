import {observationTime} from './liquidityWorkerEvidenceGuards.mjs';
import {EVIDENCE_MAX_AGE_MS} from './evidenceFreshnessV1.mjs';
// Scheduling only; consumers retain their existing TTL and proof checks.
export function nextDashboardEvidenceDeadline(input={},now=Date.now()){
 if(!Number.isFinite(now))return null;
 const deadlines=[];
 const add=(value,ttl)=>{const at=typeof value==='string'?Date.parse(value):NaN;if(Number.isFinite(at)&&at<=now&&at+ttl>=now)deadlines.push(at+ttl+1);};
 const typed=(value,kind)=>add(value,EVIDENCE_MAX_AGE_MS[kind]);
 const {result,extensions,concentration,currentLiquidity,currentCreator,liquidity,workerEvidence,verifiedHolderEnvelope}=input;
 for(const x of [result,extensions])typed(x?.observedAt,'mint_authorities');
 for(const x of [concentration?.sampledWalletObservation,workerEvidence?.holderRelationships])typed(x?.observedAt,'holder_distribution');
 for(const x of [currentLiquidity,workerEvidence?.liquidity?.currentScoringV2])typed(x?.observedAt,'executable_quotes');
 typed(liquidity?.observedAt,'pool_inventory');
 for(const x of [currentCreator,workerEvidence?.creator?.behaviourV2?.currentWallet])typed(x?.observedAt,'current_balances');
 // Only the current-control subtree, never historical transaction timestamps.
 const seen=new Set();
 const walk=node=>{if(!node||typeof node!=='object'||seen.has(node))return;seen.add(node);typed(node.observedAt,'current_allocation_controls');for(const x of Object.values(node))if(x&&typeof x==='object')walk(x);};
 walk(workerEvidence?.investigation?.materialAllocationEvidence);
 for(const allocation of Array.isArray(workerEvidence?.investigation?.jupiterLockAllocations)?workerEvidence.investigation.jupiterLockAllocations:[]){walk(allocation?.currentObservation);walk(allocation?.upgradeControl);}
 for(const at of [extensions?.observedAt,verifiedHolderEnvelope?.updatedAt,workerEvidence?.creator?.updatedAt,liquidity?.observedAt,Number.isFinite(observationTime(workerEvidence?.liquidity?.observedAt))?workerEvidence.liquidity.observedAt:null,workerEvidence?.liquidity?.lpObservation?.observedAt,workerEvidence?.liquidity?.reserveObservation?.observedAt,workerEvidence?.creator?.currentWalletObservation?.observedAt])add(at,3600000);
 return deadlines.length?Math.min(...deadlines):null;
}
