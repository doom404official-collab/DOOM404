import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import {verifyBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';
import {decodeBase58Bytes,encodeBase58Bytes} from '../lib/pumpFunCreation.mjs';
import {produceCreatorOriginRoleFact} from '../lib/creatorOriginRoleProducer.server.mjs';
import {projectCreatorOriginRoleFact} from '../lib/creatorOriginRoleFact.mjs';
import {publicTokenObservation,publicInvestigation} from '../lib/tokenInvestigationStore.mjs';
import {sharedAccountEvidence,reconcileHolderAccountFacts} from '../lib/sharedAccountEvidence.mjs';
import {practicalAssessmentV2} from '../lib/practicalScoringV2.mjs';
import {readDashboardEvidence} from '../lib/dashboardEvidenceBridge.mjs';
import {investigateToken} from '../lib/boundedTokenInvestigation.mjs';
const mint='98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump',tx=JSON.parse(fs.readFileSync(new URL('./fixtures/creator-launch-447328096.json',import.meta.url))).transaction;
const proof=verifyBoundedCreatorOrigin(tx,mint),creator=proof.creator,now=Date.now(),at=new Date(now).toISOString(),other=new PublicKey(createHash('sha256').update('other-origin-role').digest()).toBase58();
function observation(){return {version:1,mint,status:'investigation_completed',observedAt:at,historicalEvidenceProvenance:{decoderVersion:'creator-token-history-v2-balance-mint-binding',source:'admitted_finalized_rpc',immutableReceiptsRevalidated:true},creator:{creator,status:'evidence_available',attribution:structuredClone(proof),events:[],behaviourV2:{signatures:[proof.creationSignature],processedHistoricalSignatures:1}},transactionCache:[{...structuredClone(tx),meta:{...structuredClone(tx.meta),logMessages:[]}}]};}
function visible(){return publicTokenObservation(observation(),now);}
function sample(){return {version:2,atomicSubset:true,observedAt:at,supplyRaw:'1000',contextSlots:{mint:tx.slot+100,sampledAccounts:tx.slot+100},wallets:[{wallet:creator,amountRaw:'100'}],eligibleWallets:1,observedSharePct:10,largestSharePct:10,rankingComplete:false,allocationClassification:{version:1,mint,supplyRaw:'1000',allocations:[{tokenAccount:other,wallet:creator,tokenProgram:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',amountRaw:'100',sharePct:10,classification:'ordinary_wallet_account',eligible:true,infrastructureVerified:false}],accounting:{}}};}
function registry(o=visible(),extra={}){return sharedAccountEvidence({mint,creatorRoleObservations:[o],currentCreator:{mint,status:'current_wallet_unavailable'},now,...extra});}

test('missing mint and nullable observation envelopes remain unassessed without dereferencing absent evidence',()=>{
 for(const args of [{},{mint:undefined,currentCreator:null,creatorRoleObservations:[null,undefined,{}]},{mint,currentCreator:null,creatorRoleObservations:[null,undefined]}]){
  const r=sharedAccountEvidence(args);assert.equal(r.creator,null);assert.deepEqual(r.conflicts,[]);
 }
 const empty=practicalAssessmentV2({});assert.equal(empty.scores.creator_intelligence.coveragePct,0);
});

test('actual retained mint-origin receipt produces an immutable origin-only role before private cache stripping',()=>{
 const source=observation(),before=structuredClone(source),fact=produceCreatorOriginRoleFact(source,{mint,now}),out=publicTokenObservation(source,now);
 assert.equal(fact.creator,creator);assert.equal(fact.roleScope,'origin');assert.equal(fact.creationSignature,tx.transaction.signatures[0]);assert.equal(fact.creationSlot,tx.slot);assert.equal(fact.decoderVersion,proof.decoderVersion);assert.match(fact.receiptSha256,/^[a-f0-9]{64}$/);assert.equal(fact.verificationStatus,'verified_receipt_protocol_role_and_mint_birth');assert.equal(fact.currentBalanceVerified,false);assert.equal(fact.historicalBehaviourVerified,false);assert.equal(fact.beneficialOwnershipVerified,false);assert.equal(fact.scoreEligible,false);assert.equal(out.transactionCache,undefined);assert.deepEqual(out.creatorOriginRoleFact,fact);assert.deepEqual(source,before);assert.equal(JSON.stringify(fact).includes('preTokenBalances'),false);
});

for(const [name,change]of [
 ['missing receipt',o=>o.transactionCache=[]],
 ['failed receipt',o=>o.transactionCache[0].meta.err={failed:true}],
 ['unsigned mint birth',o=>o.transactionCache[0].transaction.message.accountKeys.find(k=>k.pubkey===mint).signer=false],
 ['malformed receipt',o=>o.transactionCache[0].transaction.message.instructions=[]],
 ['indexed candidate',o=>o.creator.status='INDEXED_UNVERIFIED'],
 ['unverified claim',o=>o.creator.attribution.verified=false],
 ['boolean-only claim',o=>o.creator.attribution={verified:true,mint,creator}],
 ['claimed creator disagreement',o=>{o.creator.creator=other;o.creator.attribution.creator=other;}],
 ['claimed signature disagreement',o=>o.creator.attribution.creationSignature='5'.repeat(88)],
 ['claimed role disagreement',o=>o.creator.attribution.role='fee_payer'],
 ['claimed decoder disagreement',o=>o.creator.attribution.decoderVersion='future-origin-decoder-v99'],
 ['foreign mint',o=>o.mint=other],
 ['untrusted source',o=>o.historicalEvidenceProvenance.source='indexed_candidate'],
 ['unfinished worker',o=>o.status='assessment_in_progress'],
 ['oversized private receipts',o=>o.transactionCache[0].padding='x'.repeat(96001)],
])test('server role producer rejects '+name,()=>{const o=observation();change(o);assert.equal(produceCreatorOriginRoleFact(o,{mint,now}),null);assert.equal(publicTokenObservation(o,now).creatorOriginRoleFact,undefined);});

test('a retained typed fact cannot substitute for its missing private receipt on a server reread',()=>{const o=observation();o.creatorOriginRoleFact=produceCreatorOriginRoleFact(o,{mint,now});delete o.transactionCache;assert.equal(publicTokenObservation(o,now).creatorOriginRoleFact,undefined);});

test('two synthetically conflicting decoded genesis receipts cannot select a creator',()=>{
 const o=observation(),conflicting=structuredClone(o.transactionCache[0]);let changed=false;
 for(const ix of [...conflicting.transaction.message.instructions,...conflicting.meta.innerInstructions.flatMap(g=>g.instructions)]){if(ix.programId!==proof.programId||typeof ix.data!=='string')continue;const bytes=Buffer.from(decodeBase58Bytes(ix.data)),offset=bytes.indexOf(new PublicKey(creator).toBuffer());if(offset>=0){new PublicKey(other).toBuffer().copy(bytes,offset);ix.data=encodeBase58Bytes(bytes);changed=true;break;}}
 assert.equal(changed,true);conflicting.transaction.signatures[0]='6'.repeat(88);assert.equal(verifyBoundedCreatorOrigin(conflicting,mint)?.creator,other);o.transactionCache.push(conflicting);assert.equal(produceCreatorOriginRoleFact(o,{mint,now}),null);assert.equal(publicTokenObservation(o,now).creatorOriginRoleFact,undefined);
});

test('verified worker role annotates Holder when current-wallet retrieval is unavailable without adding balances or risk evidence',()=>{
 const o=visible(),r=registry(o),s=sample(),holder=reconcileHolderAccountFacts(s,r,{now});assert.equal(r.creator.authority,creator);assert.equal(r.creator.roleScope,'origin');assert.equal(r.creator.currentBalanceVerified,false);assert.equal(holder.allocationClassification.allocations[0].classification,'creator_wallet');assert.equal(holder.allocationClassification.allocations[0].verifiedCreatorRole.authority,creator);assert.equal(holder.allocationClassification.allocations[0].amountRaw,'100');assert.equal(holder.supplyRaw,s.supplyRaw);assert.equal(holder.observedSharePct,s.observedSharePct);assert.equal(holder.allocationClassification.allocations[0].eligible,true);
 const base={now,result:{mint},concentration:{mint,sampledWalletObservation:s},currentCreator:{mint,status:'current_wallet_unavailable'}},a=practicalAssessmentV2(base),b=practicalAssessmentV2({...base,workerEvidence:{version:'1.1',mint,investigation:o}});assert.equal(b.scores.holder_intelligence.metrics.allocationClassification.allocations[0].classification,'creator_wallet');for(const k of Object.keys(a.scores)){assert.equal(a.scores[k].riskScore,b.scores[k].riskScore);assert.equal(a.scores[k].coveragePct,b.scores[k].coveragePct);}assert.equal(b.scores.creator_intelligence.metrics.currentWalletRaw,undefined);assert.equal(b.scores.creator_intelligence.metrics.verifiedSalesRaw,undefined);assert.equal(b.scores.creator_intelligence.coveragePct,0);
});

for(const [name,change]of [
 ['wrong network',o=>o.creatorOriginRoleFact.network='solana-devnet'],
 ['wrong mint',o=>o.creatorOriginRoleFact.mint=other],
 ['missing receipt hash',o=>delete o.creatorOriginRoleFact.receiptSha256],
 ['unsupported decoder',o=>o.creatorOriginRoleFact.decoderVersion='unknown'],
 ['signer-only role',o=>o.creatorOriginRoleFact.role='transaction_signer'],
 ['holding assertion',o=>o.creatorOriginRoleFact.currentBalanceVerified=true],
 ['score assertion',o=>o.creatorOriginRoleFact.scoreEligible=true],
 ['future observation',o=>o.creatorOriginRoleFact.observedAt=new Date(now+1).toISOString()],
 ['mismatched worker creator',o=>o.creator.creator=other],
 ['mismatched worker proof',o=>o.creator.attribution.creationSignature='6'.repeat(88)],
 ['expired worker envelope',o=>o.status='evidence_unavailable'],
 ['indexed worker envelope',o=>o.creator.status='INDEXED_UNVERIFIED'],
])test('shared role consumer refuses '+name,()=>{const o=visible();change(o);assert.equal(registry(o).creator,null);assert.equal(reconcileHolderAccountFacts(sample(),registry(o),{now}).allocationClassification.allocations[0].classification,'ordinary_wallet_account');});

test('current and worker creator disagreement is quarantined without choosing a creator or promoting a candidate',()=>{
 const o=visible(),currentCreator={version:2,mint,status:'verified_current_wallet',creator:other,attribution:{...proof,creator:other}};
 const r=registry(o,{currentCreator});assert.equal(r.creator,null);assert.ok(r.conflicts.some(x=>x.reason==='conflicting_creator_origin_roles'));
 const unresolved=registry(o,{currentCreator:{mint,status:'attribution_conflict'}});assert.equal(unresolved.creator,null);
 assert.equal(registry(o,{currentCreator:{mint,status:'INDEXED_UNVERIFIED',creator:other}}).creator.authority,creator);
 const booleanOnly=sharedAccountEvidence({mint,currentCreator:{mint,status:'verified_current_wallet',creator,attribution:{verified:true,mint,creator}},now});assert.equal(booleanOnly.creator,null);
});

for(const [name,mutate]of[
 ['creation signature',p=>p.creationSignature='5'.repeat(88)],
 ['creation slot',p=>p.creationSlot++],
 ['creation timestamp',p=>{p.creationTime++;p.observedAt=new Date(p.creationTime*1000).toISOString();}],
 ['creation user',p=>p.creationUser=other],
 ['protocol',p=>{p.programId='LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj';p.decoderVersion='raydium-launchlab-initialize-sdk-0.2.87';}],
 ['assigned role',p=>{p.role='protocol_launch_creator_argument_holder_reward';p.decoderVersion='pump-create-event-holder-reward-v2';p.attributionMethod='authenticated_creation_event_and_transaction_local_mint_birth';}],
])test('same creator cannot conceal conflicting current-vs-worker immutable '+name,()=>{
 const currentCreator={version:2,mint,status:'verified_current_wallet',creator,attribution:structuredClone(proof)};mutate(currentCreator.attribution);
 const r=registry(visible(),{currentCreator});assert.equal(r.creator,null);assert.ok(r.conflicts.some(c=>c.reason==='conflicting_creator_origin_roles'));
 assert.equal(reconcileHolderAccountFacts(sample(),r,{now}).allocationClassification.allocations[0].classification,'ordinary_wallet_account');
});

test('same semantic origin retains different non-role receipt hashes as provenance instead of creator conflict',()=>{
 const first=visible(),source=observation();source.transactionCache[0].meta.computeUnitsConsumed=(source.transactionCache[0].meta.computeUnitsConsumed||0)+1;
 const second=publicTokenObservation(source,now);assert.notEqual(first.creatorOriginRoleFact.receiptSha256,second.creatorOriginRoleFact.receiptSha256);
 const r=sharedAccountEvidence({mint,creatorRoleObservations:[first,second],now});
 assert.equal(r.creator.authority,creator);assert.deepEqual(r.conflicts,[]);
 assert.deepEqual(new Set(r.creator.supportingReceiptHashes),new Set([first.creatorOriginRoleFact.receiptSha256,second.creatorOriginRoleFact.receiptSha256]));
});

test('matching immutable origin tolerates supported decoder provenance and ignores wallet observation slot',()=>{
 const currentCreator={version:2,mint,status:'verified_current_wallet',creator,slot:proof.creationSlot+100000,attribution:{...proof,decoderVersion:proof.decoderVersion==='pump-fun-create_v2-prefix-v1'?'pump-fun-create_v2-quote-control-v1':'pump-fun-create_v2-prefix-v1'}};
 const r=registry(visible(),{currentCreator});assert.equal(r.creator.authority,creator);assert.deepEqual(r.conflicts,[]);
 assert.ok(r.creator.supportingDecoderVersions.includes(currentCreator.attribution.decoderVersion));
 assert.ok(r.creator.supportingDecoderVersions.includes(proof.decoderVersion));
 assert.equal(r.creator.proof.creationSlot,proof.creationSlot);
});

test('immutable origin facts survive JSON restoration while stale dynamic holder data is never relabelled',()=>{
 const o=visible(),restored=JSON.parse(JSON.stringify(o));assert.deepEqual(registry(restored).creator,registry(o).creator);assert.deepEqual(projectCreatorOriginRoleFact(restored.creatorOriginRoleFact,{mint,now}),o.creatorOriginRoleFact);
 assert.equal(registry(o,{now:now+60001}).creator.authority,creator);const s=sample();assert.equal(reconcileHolderAccountFacts(s,registry(o,{now:now+60001}),{now:now+60001}),s);
 const row={mint,status:'complete',observation:observation(),expires_at:new Date(now-1).toISOString()};assert.equal(publicInvestigation(row,now).status,'evidence_unavailable');assert.equal(publicInvestigation(row,now).creatorOriginRoleFact,undefined);
});

test('authorized dashboard read relays reverified role metadata without private receipts or extra reads',async()=>{
 let reads=0;const source=observation(),row={mint,status:'complete',observation:source,expires_at:new Date(now+60000).toISOString()},bridge=await readDashboardEvidence({mint,url:'https://fixture.supabase.co',key:'fixture-only',fetchImpl:async url=>{reads++;return Response.json(url.includes('scanner_token_investigations')?[row]:[]);}});
 assert.equal(reads,5);assert.equal(bridge.investigation.creatorOriginRoleFact.creator,creator);assert.equal(bridge.investigation.transactionCache,undefined);assert.equal(sharedAccountEvidence({mint,creatorRoleObservations:[bridge.investigation],now}).creator.authority,creator);assert.equal(JSON.stringify(bridge).includes('preTokenBalances'),false);
});

test('normal worker persists a verified origin fact even when its current-wallet inventory fails',async()=>{
 const result=await investigateToken({mint,now:()=>now,rpc:async(method,params)=>{if(method==='getTransactionsForAddress')return {data:params[0]===mint?[tx]:[],paginationToken:null};if(method==='getTokenLargestAccounts')return {context:{slot:tx.slot},value:[]};if(method==='getTokenAccountsByOwner')throw Error('inventory unavailable');throw Error('unused');}});
 assert.equal(result.creatorOriginRoleFact.creator,creator);assert.equal(result.creatorOriginRoleFact.roleScope,'origin');assert.equal(result.adaptiveCreator.currentWallet,null);assert.equal(result.creatorOriginRoleFact.currentBalanceVerified,false);const restored=publicTokenObservation(JSON.parse(JSON.stringify(result)),now);assert.equal(restored.creatorOriginRoleFact.creator,creator);assert.equal(restored.transactionCache,undefined);
});
