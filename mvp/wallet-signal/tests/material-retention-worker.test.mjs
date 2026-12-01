// Synthetic eviction/scheduling regression using a public protocol genesis.
// This does NOT independently prove any actual ANSEM material-transfer receipt.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {Keypair} from '@solana/web3.js';import {randomBytes} from 'node:crypto';import {encodeBase58Bytes} from '../lib/pumpFunCreation.mjs';
import {investigateToken} from '../lib/boundedTokenInvestigation.mjs';
import {verifyBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';
const key=()=>Keypair.generate().publicKey.toBase58();
function publicGenesis(){let x=JSON.parse(fs.readFileSync(new URL('../docs/forensic-ri76-90/ansem-origin.json',import.meta.url))).response;if(x?.content?.[0]?.text)x=JSON.parse(x.content[0].text);return x.result||x;}
const origin=publicGenesis(),mint='9cRCn9rGT8V2imeM2BaKs13yhMEais3ruM3rPvTGpump',proof=verifyBoundedCreatorOrigin(origin,mint),creator=proof.creator,program='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const nowMs=Date.parse('2026-11-29T03:00:00Z'),snapshotSlot=origin.slot+100000;
function fixture({retainOrigin=true,alterEvent=false,obsolete=false}={}){
 const source=key(),destination=key(),recipient=key(),holderWallets=[key(),key(),key()],holderAccounts=[key(),key(),key()];
 const creatorAccount=origin.meta.postTokenBalances.find(b=>b.mint===mint&&b.owner===creator);const indexedAddress=origin.transaction.message.accountKeys[creatorAccount.accountIndex].pubkey;
 // This synthetic retained event represents a previously qualified current
 // signed-transfer contract. Cryptographic producer verification is tested
 // separately; this fixture exercises eviction, scheduling and continuation.
 const signature=encodeBase58Bytes(randomBytes(64)),event={mint,creator,type:'EXTERNAL_TRANSFER_OUT',signature,instructionIndex:3,innerInstructionIndex:null,slot:origin.slot+1,amountRaw:'650000000000000',timestamp:origin.blockTime+1,independentlyVerified:true,instructionVerified:true,signatureVerified:true,...(!obsolete?{decoderVersion:'signed-token-transfer-boundary-v3'}:{}),sourceTokenAccount:source,destinationTokenAccount:destination,decimals:6,tokenProgram:program,evidenceProvenance:{slot:origin.slot+1}};
 const target={mint,creator,signature,slot:origin.slot+1,instructionIndex:3,innerInstructionIndex:null,sourceTokenAccount:source,destinationTokenAccount:destination,recipientAuthorityAtTransfer:recipient,amountRaw:event.amountRaw,decimals:6,tokenProgram:program,classification:'verified_external_transfer',saleEstablished:false,recipientCreatorControlEstablished:false,currentObservation:{slot:origin.slot+2,amountRaw:'123'},recipientHistory:{version:1,mint,tokenAccount:destination,originSignature:signature,decoderVersion:'material-recipient-account-boundary-v1',events:[],checkpoint:{paginationToken:'recipient-resume'},historyComplete:false}};
 const tx=(signature,slot=snapshotSlot)=>({version:0,slot,blockTime:Math.floor(nowMs/1000)-1,transaction:{signatures:[signature],message:{accountKeys:[{pubkey:mint,signer:false}],instructions:[]}},meta:{err:null,preTokenBalances:[],postTokenBalances:[],preBalances:[1],postBalances:[1],innerInstructions:[]}});
 const mintAccount={executable:false,owner:program,data:{parsed:{type:'mint',info:{isInitialized:true,supply:'1000000000000000',decimals:6}}}};
 const account=(owner,amount)=>({executable:false,owner:program,data:{parsed:{type:'account',info:{mint,owner,state:'initialized',tokenAmount:{amount,decimals:6}}}}});
 const system={executable:false,owner:'11111111111111111111111111111111',data:['','base64']};
 const previousObservation={mint,creator:{creator,events:[{...event,...(alterEvent?{amountRaw:'650000000000001'}:{})}]},transactionCache:[...(retainOrigin?[origin]:[]),tx('cached-a'),tx('cached-b'),tx('cached-c')],materialTransferInvestigations:[target]};
 let historyPages=0,originRequests=0;const calls=[];
 const rpc=async(method,p)=>{
  calls.push({method,p:structuredClone(p)});
  if(method==='getTransactionsForAddress'){
   if(p[0]===mint){originRequests++;return{data:[origin],paginationToken:null};}
   if(p[0]===destination){assert.equal(p[1].paginationToken,'recipient-resume');return{data:[],paginationToken:null};}
   assert.equal(p[0],indexedAddress);historyPages++;return{data:Array.from({length:12},(_,i)=>tx('history-'+historyPages+'-'+i)),paginationToken:historyPages<3?'creator-next-'+historyPages:null};
  }
  if(method==='getTokenLargestAccounts')return{context:{slot:snapshotSlot},value:holderAccounts.map(address=>({address}))};
  if(method==='getMultipleAccounts'){
   if(p[0][0]===mint&&p[0][1]===destination)return{context:{slot:snapshotSlot},value:[mintAccount,account(recipient,'456'),system]};
   if(p[0][0]===mint)return{context:{slot:snapshotSlot},value:[mintAccount,...holderWallets.map((w,i)=>account(w,String(200000000000000-i*10000000000000)))]};
   assert.deepEqual(p[0],holderWallets);return{context:{slot:snapshotSlot},value:holderWallets.map(()=>system)};
  }
  if(method==='getSignaturesForAddress')return Array.from({length:6},(_,i)=>({signature:'holder-'+p[0]+'-'+i,err:null,slot:snapshotSlot,blockTime:Math.floor(nowMs/1000)-1}));
  if(method==='getTokenAccountsByOwner')return{context:{slot:snapshotSlot},value:[{pubkey:indexedAddress,account:account(creator,'0')}]};
  if(method==='getTransaction')return tx(p[0]);
  throw Error('Unexpected '+method);
 };
 return {rpc,calls,previousObservation,target,event,get originRequests(){return originRequests;}};
}
for(const retainOrigin of [true,false])test(`warm eviction retains material target and downstream checkpoint with ${retainOrigin?'cached':'fresh'} origin`,async()=>{
 const f=fixture({retainOrigin});assert.equal(f.previousObservation.transactionCache.some(t=>t.transaction.signatures[0]===f.event.signature),false);
 const r=await investigateToken({mint,rpc:f.rpc,now:()=>nowMs,previousObservation:f.previousObservation});
 assert.ok(r.execution.requests<=18);assert.equal(r.materialTransferInvestigations.length,1,'verified target must survive original raw receipt eviction');
 const t=r.materialTransferInvestigations[0];assert.equal(t.signature,f.event.signature);assert.equal(t.destinationTokenAccount,f.target.destinationTokenAccount);assert.equal(t.currentObservation.amountRaw,'456','refresh current balance rather than reusing123');assert.equal(t.saleEstablished,false);assert.equal(t.recipientCreatorControlEstablished,false);assert.equal(t.recipientHistory.checkpoint.addressWindowExhausted,true);assert.equal(t.recipientHistory.historyComplete,false);assert.equal(r.creator.behaviourV2.ledger.externalTransferredOutRaw,f.event.amountRaw);
 assert.equal(f.calls.filter(c=>c.method==='getTransactionsForAddress'&&c.p[0]===f.target.destinationTokenAccount).length,1);
 assert.equal(f.originRequests,retainOrigin?0:1);
 assert.equal(f.calls.filter(c=>c.method==='getTransaction').length,retainOrigin?6:5,'fresh origin reserves two material reads by rescheduling one holder receipt');
});
test('mismatched retained event amount cannot restore material recipient identity',async()=>{
 const f=fixture({alterEvent:true});const r=await investigateToken({mint,rpc:f.rpc,now:()=>nowMs,previousObservation:f.previousObservation});assert.equal(r.materialTransferInvestigations.length,0);assert.equal(f.calls.filter(c=>c.method==='getTransactionsForAddress'&&c.p[0]===f.target.destinationTokenAccount).length,0);assert.ok(r.execution.requests<=18);
});
for(const failedIndex of [-1,0,1,2])test(`parallel holder windows drain out-of-order ${failedIndex<0?'success':'failure '+failedIndex} without losing creator/material evidence`,async()=>{
 const f=fixture(),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));let active=0,maxActive=0,index=0;
 const rpc=async(method,params)=>{if(method!=='getSignaturesForAddress')return f.rpc(method,params);const n=index++;active++;maxActive=Math.max(maxActive,active);try{await sleep((3-n)*5);if(n===failedIndex)throw Object.assign(Error('PROVIDER_BUDGET'),{code:'PROVIDER_BUDGET'});return await f.rpc(method,params);}finally{active--;}};
 const r=await investigateToken({mint,rpc,now:()=>nowMs,previousObservation:f.previousObservation});
 assert.equal(index,3);assert.equal(maxActive,3);assert.equal(active,0);assert.ok(r.execution.requests<=18);assert.equal(r.execution.holderWalletsInvestigated,3);assert.equal(r.creator.behaviourV2.ledger.externalTransferredOutRaw,f.event.amountRaw);assert.equal(r.materialTransferInvestigations.length,1);assert.equal(r.materialTransferInvestigations[0].currentObservation.amountRaw,'456');assert.equal(r.materialTransferInvestigations[0].recipientHistory.checkpoint.addressWindowExhausted,true);
 if(failedIndex>=0){assert.equal(r.holderRelationships,null);assert.ok(r.execution.failures.some(f=>f.producer==='holder_relationships'));}
});


test('unversioned retained assertion remains quarantined without current receipt or archive proof',async()=>{
 const f=fixture({obsolete:true}),saved=structuredClone(f.previousObservation);const r=await investigateToken({mint,rpc:f.rpc,now:()=>nowMs,previousObservation:f.previousObservation,loadCreatorEvents:async()=>[]});
 assert.equal(r.creator.behaviourV2.ledger.externalTransferredOutRaw,'0');const retained=r.creator.events.find(event=>event.signature===f.event.signature);assert.equal(retained.independentlyVerified,false);assert.equal(retained.archiveQuarantineReason,'obsolete_producer');assert.equal(retained.sourceTokenAccount,f.target.sourceTokenAccount);assert.equal(retained.destinationTokenAccount,f.target.destinationTokenAccount);assert.equal(r.creatorArchiveRevalidation.status,'bounded_revalidation_pending');assert.equal(r.creatorArchiveRevalidation.pendingTransactions,1);assert.ok(r.execution.requests<=18);assert.deepEqual(f.previousObservation,saved);
});

test('verified historical target and archived recipient movements survive failed fresh holder/mint snapshot',async()=>{
 const f=fixture(),observedAt=new Date(nowMs).toISOString(),version='material-transfer-target-v1',sourceEvent={...f.event,decoderVersion:version,materialTargetProofVerified:true,evidenceProvenance:{mint,transactionSignature:f.event.signature,instructionIdentifier:f.event.signature+':3:outer',amountRaw:f.event.amountRaw,slot:f.event.slot,decoderVersion:version,sourceProvider:'synthetic_rpc',sourceMethod:'getTransaction',observedAt}},fact={...f.target,timestamp:f.event.timestamp,evidenceType:'material_transfer_target',decoderVersion:version,verificationStatus:'verified_material_transfer_target',supplyRawAtObservation:'1000000000000000',sourceProvider:'synthetic_rpc',sourceMethod:'getTransaction',observedAt,sourceEvent};
 delete fact.currentObservation;delete fact.recipientHistory;f.previousObservation.materialTransferTargetFacts=[fact];
 const events=Array.from({length:35},(_,n)=>({signature:encodeBase58Bytes(randomBytes(64)),instructionIndex:n,innerInstructionIndex:null,slot:f.target.slot+n+1,timestamp:Math.floor(nowMs/1000)-1,mint,tokenProgram:program,amountRaw:String(n+1),direction:'outgoing',sourceTokenAccount:f.target.destinationTokenAccount,destinationTokenAccount:key(),sourceAuthorityAtTransaction:f.target.recipientAuthorityAtTransfer,destinationAuthorityAtTransaction:key(),classification:'verified_recipient_account_transfer',verificationStatus:'verified_instruction_and_account_balance',evidenceType:'recipient_account_transfer',saleEstablished:false,recipientCreatorControlEstablished:false,decoderVersion:'material-recipient-account-boundary-v1',sourceProvider:'synthetic_rpc',sourceMethod:'getTransactionsForAddress'}));
 let loads=0;const r=await investigateToken({mint,previousObservation:f.previousObservation,now:()=>nowMs,loadMaterialRecipientEvents:async(m,t)=>{loads++;assert.equal(m,mint);assert.equal(t.signature,f.target.signature);return {events,validatedEvents:events,conflictingInstructionIds:[]};},rpc:async(method,p)=>{if(method==='getMultipleAccounts'&&p[0][0]===mint)throw Object.assign(Error('private endpoint never published'),{code:-32016});return f.rpc(method,p);}});
 assert.ok(r.execution.requests<=18);assert.equal(loads,1);assert.equal(r.materialTransferTargetFacts.length,1);assert.equal(r.materialTransferInvestigations.length,1);const target=r.materialTransferInvestigations[0];assert.equal(target.materialityBasis,'verified_historical_supply_observation');assert.equal(target.supplyRawAtObservation,'1000000000000000');assert.equal(target.currentObservation,null);assert.equal(target.recipientHistory.events.length,35);assert.equal(target.recipientHistory.validatedEvents,undefined);assert.equal(target.recipientHistory.checkpoint.addressWindowExhausted,true);assert.equal(r.creator.behaviourV2.ledger.externalTransferredOutRaw,f.event.amountRaw);const failure=r.execution.failures.find(x=>x.producer==='holder_relationships');assert.equal(failure.phase,'mint_holder_snapshot');assert.equal(failure.failureCode,-32016);assert.equal(JSON.stringify(r).includes('private endpoint'),false);
});
