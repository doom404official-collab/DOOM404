import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PUMP_AMM_SDK} from '@pump-fun/pump-swap-sdk';
import {inspectRoutedTokenTrades} from '../lib/routedTokenTrade.mjs';
import {decodeInstructionBytes} from '../lib/liquidityInstructionBytes.mjs';
import {deduplicateCreatorEvents} from '../lib/creatorHistoryAccountingV1.mjs';

// Synthetic counterexample derived from a retained supported PumpSwap layout.
// This is a parser regression, not an independent on-chain qualification case.
function roundTrip(){
 const transaction=JSON.parse(fs.readFileSync(new URL('../docs/forensic-ri76-90/dcty-history-3.json',import.meta.url))).response.result;
 const original=transaction.meta.innerInstructions.find(g=>g.index===2).instructions;
 const sell=structuredClone(original[0]),saleBase=structuredClone(original[1]),saleQuote=structuredClone(original[2]),fee=structuredClone(original[3]);
 const amount=saleBase.parsed.info.tokenAmount.amount,quote='38000';
 const buy=structuredClone(sell),bytes=Buffer.alloc(24);
 bytes.set(PUMP_AMM_SDK.offlineProgram.idl.instructions.find(ix=>ix.name==='buyV2').discriminator);
 bytes.writeBigUInt64LE(BigInt(amount),8);bytes.writeBigUInt64LE(BigInt(quote),16);buy.data=bytes;
 const bought=structuredClone(saleBase),paid=structuredClone(saleQuote);
 [bought.parsed.info.source,bought.parsed.info.destination]=[saleBase.parsed.info.destination,saleBase.parsed.info.source];
 bought.parsed.info.authority=sell.accounts[0];
 [paid.parsed.info.source,paid.parsed.info.destination]=[saleQuote.parsed.info.destination,saleQuote.parsed.info.source];
 paid.parsed.info.authority=sell.accounts[1];paid.parsed.info.tokenAmount.amount=quote;
 transaction.transaction.message.instructions=[transaction.transaction.message.instructions[2]];
 transaction.meta.innerInstructions=[{index:0,instructions:[sell,saleBase,saleQuote,fee,buy,bought,paid]}];
 transaction.meta.postTokenBalances=structuredClone(transaction.meta.preTokenBalances);
 const keys=transaction.transaction.message.accountKeys.map(k=>k.pubkey??k);
 for(const ix of [saleBase,saleQuote,fee,bought,paid]){
  const p=ix.parsed.info,n=BigInt(p.tokenAmount.amount);
  for(const [address,sign]of [[p.source,-1n],[p.destination,1n]]){
   const b=transaction.meta.postTokenBalances.find(b=>keys[b.accountIndex]===address);
   assert.ok(b);b.uiTokenAmount.amount=(BigInt(b.uiTokenAmount.amount)+sign*n).toString();
  }
 }
 return {mint:sell.accounts[3],creator:sell.accounts[1],signature:transaction.transaction.signatures[0],transaction};
}

test('separate settled purchase and sale survive an exactly zero aggregate target delta',()=>{
 const input=roundTrip(),r=inspectRoutedTokenTrades(input);
 assert.equal(r.events.length,2);
 assert.deepEqual(r.events.map(e=>e.type),['VERIFIED_SALE','PURCHASE']);
 assert.deepEqual(r.events.map(e=>e.innerInstructionIndex),[1,5]);
 assert.ok(r.events.every(e=>e.targetBoundaryNetRaw==='0'&&e.custodyReconciliation.netRaw==='0'));
 assert.equal(r.events[0].amountRaw,r.events[1].amountRaw);
 assert.deepEqual(r.events.map(e=>e.quoteAmountRaw),['37796','38000']);
 assert.equal(deduplicateCreatorEvents([...r.events,...r.events]).length,2);
});

test('zero net does not verify unsettled movements or bypass custody conservation',()=>{
 const input=roundTrip();
 input.transaction.meta.innerInstructions[0].instructions[6].parsed.info.authority='11111111111111111111111111111111';
 const result=inspectRoutedTokenTrades(input);
 assert.deepEqual(result.events.map(e=>e.type),['VERIFIED_SALE']);
 assert.ok(result.checks.some(c=>c.reason==='invalid_settlement_amount_or_authority'));
 const corrupt=roundTrip();corrupt.transaction.meta.innerInstructions[0].instructions[5].parsed.info.tokenAmount.amount='1';
 assert.equal(inspectRoutedTokenTrades(corrupt).events.length,0);
});

test('zero-net target movements without a supported economic instruction abstain',()=>{
 const input=roundTrip();
 for(const ix of input.transaction.meta.innerInstructions[0].instructions)if(ix.data)ix.data=Buffer.alloc(decodeInstructionBytes(ix.data).length);
 assert.equal(inspectRoutedTokenTrades(input).events.length,0);
});
