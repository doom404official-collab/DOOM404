import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Keypair} from '@solana/web3.js';
import {investigateToken} from '../lib/boundedTokenInvestigation.mjs';
import {verifyBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';
import {projectCreatorHistoryAccounting} from '../lib/creatorHistoryAccountingV1.mjs';
const mint='98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump',TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const original=JSON.parse(fs.readFileSync(new URL('./fixtures/creator-launch-447328096.json',import.meta.url))).transaction;
const creator=verifyBoundedCreatorOrigin(original,mint).creator;
const fresh=()=>Keypair.generate().publicKey.toBase58();
async function scan({retained=null,currentAmount='0',history=null}={}){
 const origin=structuredClone(original);origin.meta.postTokenBalances=origin.meta.postTokenBalances.filter(b=>b.owner!==creator);
 const current=history?.transaction.message.accountKeys[1].pubkey||fresh(),calls=[];
 const result=await investigateToken({mint,previousObservation:retained?{mint,creator:{creator,events:[retained]}}:null,rpc:async(method,params)=>{
  calls.push({method,params});
  if(method==='getTokenLargestAccounts')return {context:{slot:origin.slot+10},value:[]};
  if(method==='getTokenAccountsByOwner')return {context:{slot:origin.slot+10},value:[{pubkey:current,account:{owner:TOKEN,executable:false,data:{parsed:{type:'account',info:{mint,owner:creator,tokenAmount:{amount:currentAmount,decimals:6}}}}}}]};
  if(method==='getTransactionsForAddress')return params[0]===mint?{data:[origin],paginationToken:null}:{data:history&&params[0]===current?[history]:[],paginationToken:null};
  throw Error('Unexpected RPC '+method);
 }});
 return {result,calls};
}
function retained(slot){return {mint,creator,signature:'4'.repeat(88),instructionIndex:0,innerInstructionIndex:null,type:'VERIFIED_SALE',amountRaw:'100',timestamp:original.blockTime+1,...(slot===undefined?{}:{slot}),independentlyVerified:true,instructionVerified:true,settlementVerified:true,decoderVersion:'pump-trade-cpi-boundary-v9'};}

test('post-closing sale stays in historical evidence without fabricating a balance discrepancy or fallback',async()=>{
 const event=retained(original.slot+20),{result,calls}=await scan({retained:event});
 assert.equal(result.creator.behaviourV2.ledger.verifiedSoldRaw,'100');
 assert.ok(result.creator.events.some(e=>e.signature===event.signature&&e.amountRaw==='100'));
 assert.equal(result.creatorAccounting.verifiedOutflowsRaw,'0');
 assert.equal(result.creatorAccounting.unexplainedDifferenceRaw,'0');
 assert.equal(result.creatorAccounting.eventWindow.excludedAfterClosingCount,1);
 assert.equal(result.creatorAccounting.eventWindow.closingObservationSlot,original.slot+10);
 assert.equal(result.creatorAccounting.historyComplete,false);
 assert.equal(result.creatorRecoveryPlan,undefined);
 assert.deepEqual(projectCreatorHistoryAccounting(result.creatorAccounting,mint,creator).eventWindow,result.creatorAccounting.eventWindow);
 assert.equal(calls.some(c=>c.method==='getTransactionsForAddress'&&c.params[0]===creator),false);
});

test('a retained accepted event without a recoverable slot leaves closing reconciliation explicitly unassessed',async()=>{
 const event=retained(),{result,calls}=await scan({retained:event});
 assert.equal(result.creator.behaviourV2.ledger.verifiedSoldRaw,'100');
 assert.equal(result.creatorAccounting.closingBalanceRaw,null);
 assert.equal(result.creatorAccounting.unexplainedDifferenceRaw,null);
 assert.equal(result.creatorAccounting.eventWindow.unknownEventSlotCount,1);
 assert.equal(result.creatorAccounting.eventWindow.unassessedReason,'event_slot_unavailable');
 assert.equal(result.creatorAccounting.eventWindow.slotBoundaryVerified,false);
 assert.equal(result.creatorAccounting.historyComplete,false);
 assert.deepEqual(projectCreatorHistoryAccounting(result.creatorAccounting,mint,creator).eventWindow,result.creatorAccounting.eventWindow);
 assert.equal(calls.some(c=>c.method==='getTransactionsForAddress'&&c.params[0]===creator),false);
});

test('provisional events use their actual receipt slot before provenance annotation',async()=>{
 const source=fresh(),destination=fresh(),sender=fresh(),row=(accountIndex,owner,amount)=>({accountIndex,mint,owner,programId:TOKEN,uiTokenAmount:{amount,decimals:6}});
 const history={version:0,slot:original.slot+2,blockTime:original.blockTime+2,transaction:{signatures:['receipt-slot-recovery'],message:{accountKeys:[{pubkey:source},{pubkey:destination},{pubkey:sender,signer:true},{pubkey:creator}],instructions:[{programId:TOKEN,parsed:{type:'transferChecked',info:{source,destination,mint,authority:sender,tokenAmount:{amount:'100',decimals:6}}}}]}},meta:{err:null,innerInstructions:[],preTokenBalances:[row(0,sender,'200'),row(1,creator,'0')],postTokenBalances:[row(0,sender,'100'),row(1,creator,'100')]}};
 const {result,calls}=await scan({history,currentAmount:'100'});
 assert.equal(result.creatorAccounting.verifiedInflowsRaw,'100');
 assert.equal(result.creatorAccounting.unexplainedDifferenceRaw,'0');
 assert.equal(result.creatorAccounting.eventWindow.unknownEventSlotCount,0);
 assert.equal(result.creatorAccounting.eventWindow.acceptedWithinClosingCount,1);
 assert.equal(result.creatorRecoveryPlan,undefined);
 assert.equal(calls.some(c=>c.method==='getTransactionsForAddress'&&c.params[0]===creator),false);
 assert.equal(result.creator.events[0].slot,history.slot);
});

test('saved-report accounting projection validates slot scope and never upgrades an unknown boundary',async()=>{
 const {result}=await scan({retained:retained()}),base=result.creatorAccounting;
 for(const mutate of [v=>v.eventWindow.unknownEventSlotCount=-1,v=>v.eventWindow.excludedAfterClosingCount=1.5,v=>v.eventWindow.acceptedWithinClosingCount=Number.MAX_SAFE_INTEGER+1,v=>v.eventWindow.conflictingEventSlotCount='0',v=>v.eventWindow.closingObservationSlot=-1,v=>v.eventWindow.slotBoundaryVerified=true,v=>v.eventWindow.unassessedReason=null,v=>v.closingBalanceRaw='0',v=>v.unexplainedDifferenceRaw='0',v=>v.eventWindow.historyComplete=true]){const invalid=structuredClone(base);mutate(invalid);assert.equal(projectCreatorHistoryAccounting(invalid,mint,creator),null);}
 const withoutScope=structuredClone(base);delete withoutScope.eventWindow;assert.ok(projectCreatorHistoryAccounting(withoutScope,mint,creator),'older reports retain their original bounded projection');
 const extra=structuredClone(base);extra.eventWindow.scope='<untrusted>';extra.eventWindow.privateCursor='must-not-escape';const projection=projectCreatorHistoryAccounting(extra,mint,creator);assert.equal(projection.eventWindow.privateCursor,undefined);assert.equal(projection.eventWindow.scope,base.eventWindow.scope);assert.equal(projection.eventWindow.unassessedReason,'event_slot_unavailable');
 const missingClosingSlot=structuredClone(base);Object.assign(missingClosingSlot.eventWindow,{closingObservationSlot:null,unassessedReason:'closing_observation_slot_unavailable'});assert.equal(projectCreatorHistoryAccounting(missingClosingSlot,mint,creator).eventWindow.closingObservationSlot,null);
});
