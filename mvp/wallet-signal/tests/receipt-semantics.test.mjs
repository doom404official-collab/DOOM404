import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareReceipts,assessStoredPair} from '../lib/receiptSemantics.mjs';

const original=JSON.parse(readFileSync(new URL('./fixtures/creator-launch-447328096.json',import.meta.url))).transaction;
const row=x=>x.meta.postTokenBalances[0];
function check(edit,expected){
 const copy=structuredClone(original);
 edit(copy);
 const before=JSON.stringify(copy),report=compareReceipts(original,copy);
 assert.equal(report.outcome,expected,JSON.stringify(report));
 assert.equal(compareReceipts(copy,original).outcome,expected);
 assert.equal(JSON.stringify(copy),before);
 return report;
}
test('canonical token rows are keyed by account index, decimal formatting and JSON order are immaterial',()=>{
 const report=check(t=>{
  const ui=row(t).uiTokenAmount;
  ui.uiAmountString+='00';delete ui.uiAmount;
  t.meta.postTokenBalances.reverse();
  t.transaction=Object.fromEntries(Object.entries(t.transaction).reverse());
 },'representation_only');
 assert.equal(...report.canonicalHashes);
 assert.deepEqual(report.normalized,['meta.postTokenBalances']);
});
test('unknown enrichment, missing coverage and malformed indices cannot manufacture agreement',()=>{
 for(const change of [t=>delete row(t).owner,t=>delete t.transactionIndex,t=>t.extended={vendor:42},
  t=>t.meta.preTokenBalances=null,t=>t.meta.innerInstructions=null,t=>t.meta.postTokenBalances.pop(),
  t=>t.meta.postTokenBalances.push(row(t)),t=>row(t).accountIndex=256,t=>delete row(t).uiTokenAmount.amount,
  t=>row(t).uiTokenAmount.uiAmountString='0',t=>t.meta.loadedAddresses={writable:[],readonly:[]}])
  check(change,'insufficient_evidence');
});
test('material conflicts remain visible and distinct from different transaction identities',()=>{
 for(const change of [t=>t.slot++,t=>t.version=t.version===0?'legacy':0,t=>t.meta.err={InstructionError:[0,'failure']},
  t=>t.transaction.message.accountKeys.reverse(),t=>row(t).owner=row(t).mint,t=>row(t).mint=row(t).owner,
  t=>row(t).uiTokenAmount.amount='0',t=>row(t).uiTokenAmount.decimals++,t=>t.meta.innerInstructions[0].index++])
  assert.ok(check(change,'contradiction').contradictions.length);
 check(t=>t.transaction.signatures[0]='1'.repeat(64),'identity_mismatch');
});
test('one base unit above safe integer precision is material',()=>{
 const a=structuredClone(original);
 row(a).uiTokenAmount={decimals:9,amount:'9007199254740992'};
 const b=structuredClone(a);row(b).uiTokenAmount.amount='9007199254740993';
 assert.equal(compareReceipts(a,b).outcome,'contradiction');
});
test('digest and field masks alone cannot prove agreement, contradiction or a creator',()=>{
 const result=assessStoredPair({recovery:{comparison:['postTokenBalances','additional_fields']}});
 assert.equal(result.outcome,'insufficient_evidence');assert.equal(result.creator,null);
});
test('exact decimals corroborate small display differences but never excuse disputed block order',()=>{
 const a=structuredClone(original);
 a.transactionIndex=0;
 row(a).uiTokenAmount={amount:'9807047619047609500',decimals:5,uiAmountString:'98070476190476.095',uiAmount:98070476190476.11};
 const b=structuredClone(a);
 row(b).uiTokenAmount.uiAmount=98070476190476.12;
 assert.equal(compareReceipts(a,b).outcome,'representation_only');
 b.transactionIndex=86;
 const result=compareReceipts(a,b);
 assert.equal(result.outcome,'contradiction');
 assert.deepEqual(result.contradictions,['transactionIndex']);
 assert.deepEqual(result.normalized,['meta.postTokenBalances']);
 delete b.transactionIndex;
 assert.equal(compareReceipts(a,b).outcome,'insufficient_evidence');
 b.transactionIndex=0;
 row(b).uiTokenAmount.uiAmount=98070476190477;
 assert.equal(compareReceipts(a,b).outcome,'insufficient_evidence');
 delete row(b).uiTokenAmount.uiAmountString;
 row(b).uiTokenAmount.uiAmount=98070476190476.12;
 assert.equal(compareReceipts(a,b).outcome,'insufficient_evidence');
 row(b).uiTokenAmount.amount='9807047619047609501';
 assert.equal(compareReceipts(a,b).outcome,'contradiction');
});
