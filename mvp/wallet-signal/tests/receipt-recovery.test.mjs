import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {encodeBase58Bytes} from '../lib/pumpFunCreation.mjs';
import {investigateToken} from '../lib/boundedTokenInvestigation.mjs';
import {continuationDecision,recordContinuation} from '../lib/progressiveContinuation.mjs';
import {publicTokenObservation} from '../lib/tokenInvestigationStore.mjs';
const mint='98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump';
const tx=JSON.parse(readFileSync(new URL('./fixtures/creator-launch-447328096.json',import.meta.url))).transaction;
const digest=t=>createHash('sha256').update(JSON.stringify(t)).digest('hex');
const variant=(signature,delta)=>{const t=structuredClone(tx);t.transaction.signatures[0]=signature;t.meta.fee+=delta;return t;};
const reason='conflicting_full_receipt_variants';
function fixture(n){
 const receiptConflictDiagnostics=Array.from({length:n},(_,i)=>{
  const signature=encodeBase58Bytes(Buffer.alloc(64,i+1));
  return {signature,reason,receiptHashes:[0,1].map(d=>digest(variant(signature,d)))};
 });
 return {mint,version:1,investigationRevision:32,status:'investigation_completed',historyComplete:false,creator:{status:'attribution_conflict',reason},execution:{stopReason:reason},receiptConflictDiagnostics,transactionCache:[]};
}
const eligible=o=>continuationDecision({mint,status:'complete',observation:o,updated_at:'2026-01-01T00:00:00Z'},Date.parse('2026-02-01T00:00:00Z')).eligible;
async function run(previousObservation,rpc){
 const next=await investigateToken({mint,scheduled:true,previousObservation,rpc,providerName:'alchemy',alternateProviderName:'helius'});
 next.progressiveContinuation=recordContinuation(previousObservation,next);
 return JSON.parse(JSON.stringify(next));
}
test('20 disputes resume by signature with independent finalized reads and no economic promotion',async()=>{
 const original=fixture(20),seen=new Set();let row=original;
 for(const remaining of [12,4,0]){
  assert.ok(eligible(row));
  row=await run(row,async(method,[signature,options],{provider})=>{
   assert.equal(method,'getTransaction');assert.equal(options.commitment,'finalized');
   const key=signature+provider;assert.ok(!seen.has(key));seen.add(key);
   return variant(signature,Number(provider==='secondary'));
  });
  assert.equal(row.receiptRecovery.pending,remaining);assert.ok(row.execution.requests<=18);
  assert.deepEqual(row.receiptConflictDiagnostics,original.receiptConflictDiagnostics);
  assert.equal(row.creator.creator,undefined);assert.equal(row.historyComplete,false);
  assert.equal(publicTokenObservation(row).receiptRecovery,undefined);
 }
 assert.equal(seen.size,40);assert.ok(!eligible(row));
 assert.ok(row.receiptRecovery.results.every(r=>r.reproduced&&r.comparison.includes('fee')));
});
test('missing and mismatched signatures stay unresolved, retry only unfinished rows and stop',async()=>{
 let o=fixture(2);const counts=[0,0];
 for(let i=0;i<3;i++)o=await run(o,async(_,[s],{provider})=>{
  const index=Number(s===o.receiptConflictDiagnostics[1].signature);counts[index]++;
  if(index)return provider==='primary'?null:variant('not-the-signature',0);
  return variant(s,0);
 });
 assert.deepEqual(counts,[2,6]);assert.equal(o.receiptRecovery.results[0].disposition,'current_agreement');
 assert.equal(o.receiptRecovery.results[1].helius.status,'signature_mismatch');
 assert.equal(o.creator.status,'attribution_conflict');assert.ok(!eligible(o));
});
test('malformed records, duplicate targets and admission rejection fail closed',async()=>{
 const a=fixture(2);a.receiptConflictDiagnostics[1]=a.receiptConflictDiagnostics[0];assert.ok(!eligible(a));
 const b=fixture(1);b.receiptConflictDiagnostics[0].signature='1';assert.ok(!eligible(b));
 let calls=0;await assert.rejects(run(fixture(1),async()=>{calls++;throw Error('CAPACITY_EXHAUSTED')}),/CAPACITY_EXHAUSTED/);assert.equal(calls,1);
});
test('scheduled semantic agreement is private and replayable without promoting a creator',async()=>{
 const {replayReceiptPair}=await import('../lib/receiptRecovery.mjs');
 const row=await run(fixture(1),async(_,[s],{provider})=>{
  const t=variant(s,0);
  if(provider==='secondary')t.meta.postTokenBalances.reverse();
  return t;
 });
 const r=row.receiptRecovery.results[0];
 assert.equal(r.semantic.outcome,'representation_only');
 assert.equal(replayReceiptPair(r).outcome,'representation_only');
 assert.equal(row.creator.creator,undefined);
 assert.ok(!JSON.stringify(publicTokenObservation(row)).includes(r.packet.data));
 r.helius.digest=r.alchemy.digest;
 assert.equal(replayReceiptPair(r),null);
});
