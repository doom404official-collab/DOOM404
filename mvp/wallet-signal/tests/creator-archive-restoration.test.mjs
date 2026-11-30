import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {restoreCreatorArchiveRows} from '../lib/creatorArchiveRestore.mjs';
import {createTokenInvestigationStore} from '../lib/tokenInvestigationStore.mjs';
import {summarizeCreatorAcquisitionLedger} from '../lib/creatorAcquisitionLedger.mjs';
import {verifyBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';
import {investigateToken} from '../lib/boundedTokenInvestigation.mjs';
import {PublicKey} from '@solana/web3.js';
const mint='98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump';
const launch=JSON.parse(fs.readFileSync(new URL('./fixtures/creator-launch-447328096.json',import.meta.url))).transaction;
const creator=verifyBoundedCreatorOrigin(launch,mint).creator,now=Date.parse('2026-11-29T10:00:00Z');
function row(amount='9007199254740993'){
 const signature='4'.repeat(88),observedAt='2026-11-28T12:00:00Z';
 const e={mint,creator,signature,instructionIndex:2,innerInstructionIndex:null,type:'EXTERNAL_RECEIPT',amountRaw:amount,timestamp:1,slot:25,independentlyVerified:true,instructionVerified:true,signatureVerified:true,decoderVersion:'signed-token-transfer-boundary-v2',verificationStatus:'verified_instruction_and_balance_evidence',evidenceProvenance:{mint,evidenceType:'EXTERNAL_RECEIPT',transactionSignature:signature,instructionIdentifier:signature+':2:outer',amountRaw:amount,slot:25,decoderVersion:'signed-token-transfer-boundary-v2',sourceProvider:'helius',sourceMethod:'getTransactionsForAddress',observedAt,attributionBasis:'verified_protocol_creator',retrievedThisPass:true,historyComplete:false}};
 return {namespace:'runtime',mint,creator,signature,instruction_id:e.evidenceProvenance.instructionIdentifier,evidence_type:e.type,decoder_version:e.decoderVersion,amount_raw:amount,slot:'25',source_provider:'helius',observed_at:observedAt,attribution_basis:e.evidenceProvenance.attributionBasis,verification_status:e.verificationStatus,evidence:e};
}
test('archive restores exact immutable events after observation and raw receipt loss, without fresh provenance',()=>{
 const original=row(),saved=structuredClone(original),events=restoreCreatorArchiveRows([original],{mint,creator,now});
 assert.equal(events[0].amountRaw,'9007199254740993');assert.equal(events[0].evidenceProvenance.retrievedThisPass,false);assert.equal(events[0].evidenceProvenance.observedAt,original.observed_at);assert.equal(events[0].evidenceProvenance.restoredFrom,'immutable_runtime_archive');assert.deepEqual(original,saved);
});
test('archive namespace, cross-token, cross-creator, instruction, amount and provenance contamination fails closed',()=>{
 for(const change of [r=>r.namespace='qualification:1-1',r=>r.mint='1'.repeat(32),r=>r.creator='1'.repeat(32),r=>r.instruction_id='wrong',r=>r.amount_raw='7',r=>r.evidence.evidenceProvenance.amountRaw='7',r=>r.evidence.evidenceProvenance.sourceProvider='unrelated',r=>r.evidence.evidenceProvenance.observedAt='2099-01-01',r=>r.evidence.instructionVerified=false,r=>r.evidence.verificationStatus='unverified']){const r=row();change(r);assert.throws(()=>restoreCreatorArchiveRows([r],{mint,creator,now}),/INTEGRITY/);}
});
test('duplicate archive variants deduplicate; conflicting exact instruction amounts remain quarantined',()=>{
 const events=restoreCreatorArchiveRows([row(),row(),row('7')],{mint,creator,now});assert.equal(events.length,2);
 const ledger=summarizeCreatorAcquisitionLedger({mint,creator,events});assert.equal(ledger.acceptedCount,0);assert.equal(ledger.totalAcquiredRaw,'0');assert.ok(ledger.rejected.some(r=>r.reason==='CONFLICTING_DUPLICATE'));
});
test('over-limit archive reads restore no partial instruction groups',()=>{
 assert.throws(()=>restoreCreatorArchiveRows(Array.from({length:513},()=>row()),{mint,creator,now}),/BOUND/);
 const large=row();large.evidence.extra='x'.repeat(196608);assert.throws(()=>restoreCreatorArchiveRows([large],{mint,creator,now}),/BOUND/);
});
test('obsolete and generic producer tags quarantine the instruction across old/new snapshots without revalidation',()=>{
 for(const version of ['bounded-creator-proof-pipeline-v10','signed-token-transfer-boundary-v1','pump-trade-cpi-boundary-v4','future-producer-v99']){
  const old=row();old.decoder_version=version;old.evidence.decoderVersion=version;old.evidence.evidenceProvenance.decoderVersion=version;
  const events=restoreCreatorArchiveRows([old,row()],{mint,creator,now});assert.ok(events.some(e=>e.archiveQuarantined));
  const ledger=summarizeCreatorAcquisitionLedger({mint,creator,events:[row().evidence,...events]});assert.equal(ledger.acceptedCount,0);assert.equal(ledger.totalAcquiredRaw,'0');
 }
});
test('current direct DBC archive accepts only the pinned swap producer and settled purchase/sale classes',()=>{
 function dbc(type){const r=row();r.decoder_version=r.evidence.decoderVersion=r.evidence.evidenceProvenance.decoderVersion='meteora-dbc-direct-exact-in-quote-fee-v1';r.evidence_type=r.evidence.type=r.evidence.evidenceProvenance.evidenceType=type;Object.assign(r.evidence,{protocol:'meteora_dbc',protocolInstruction:'swap',settlementVerified:true});return r;}
 for(const version of ['v1','v2'])for(const type of ['PURCHASE','VERIFIED_SALE']){const r=dbc(type);r.decoder_version=r.evidence.decoderVersion=r.evidence.evidenceProvenance.decoderVersion='meteora-dbc-direct-exact-in-quote-fee-'+version;assert.equal(restoreCreatorArchiveRows([r],{mint,creator,now})[0].independentlyVerified,true);}
 for(const mutate of [r=>r.evidence.protocol='other',r=>r.evidence.protocolInstruction='swap2',r=>{r.evidence_type=r.evidence.type=r.evidence.evidenceProvenance.evidenceType='EXTERNAL_RECEIPT';},r=>{r.decoder_version=r.evidence.decoderVersion=r.evidence.evidenceProvenance.decoderVersion='meteora-dbc-direct-exact-in-quote-fee-v0';}]){const r=dbc('PURCHASE');mutate(r);assert.equal(restoreCreatorArchiveRows([r],{mint,creator,now})[0].archiveQuarantined,true);}
 const unproved=dbc('PURCHASE');unproved.evidence.settlementVerified=false;assert.throws(()=>restoreCreatorArchiveRows([unproved],{mint,creator,now}),/INTEGRITY/);
});
test('Pump routed v6 preserves historical event-layout metadata and valid v5 archives without relaxing settlement',()=>{
 function pump(version,type){const r=row();r.decoder_version=r.evidence.decoderVersion=r.evidence.evidenceProvenance.decoderVersion=version;r.evidence_type=r.evidence.type=r.evidence.evidenceProvenance.evidenceType=type;Object.assign(r.evidence,{protocol:'pump_fun',protocolInstruction:type==='PURCHASE'?'buy':'sell',settlementVerified:true,nativeTradeEventLayout:'complete_cashback_82dacacf',quoteMint:'So11111111111111111111111111111111111111112',quoteAmountRaw:'7',quoteSettlement:'native_sol_system_transfers'});return r;}
 for(const version of ['pump-trade-cpi-boundary-v5','pump-trade-cpi-boundary-v6','pump-trade-cpi-boundary-v7'])for(const type of ['PURCHASE','VERIFIED_SALE']){const r=pump(version,type),saved=structuredClone(r),restored=restoreCreatorArchiveRows([r],{mint,creator,now})[0];assert.equal(restored.independentlyVerified,true);assert.equal(restored.nativeTradeEventLayout,'complete_cashback_82dacacf');assert.equal(restored.quoteAmountRaw,'7');assert.equal(restored.quoteSettlement,'native_sol_system_transfers');assert.deepEqual(r,saved);}
 const old=pump('pump-trade-cpi-boundary-v5','VERIFIED_SALE');delete old.evidence.nativeTradeEventLayout;const oldRestored=restoreCreatorArchiveRows([old],{mint,creator,now})[0];assert.equal(oldRestored.independentlyVerified,true);assert.equal(oldRestored.nativeTradeEventLayout,undefined);
 const unproved=pump('pump-trade-cpi-boundary-v6','PURCHASE');unproved.evidence.settlementVerified=false;assert.throws(()=>restoreCreatorArchiveRows([unproved],{mint,creator,now}),/INTEGRITY/);
 const wrongClass=pump('pump-trade-cpi-boundary-v6','EXTERNAL_RECEIPT');assert.equal(restoreCreatorArchiveRows([wrongClass],{mint,creator,now})[0].archiveQuarantined,true);
});
test('v7 native cashback archive retains only the canonical bounded sale proof without economic ownership claims',()=>{
 const recipient=PublicKey.findProgramAddressSync([Buffer.from('user_volume_accumulator'),new PublicKey(creator).toBuffer()],new PublicKey('6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'))[0].toBase58();
 function cashback(){const r=row();r.decoder_version=r.evidence.decoderVersion=r.evidence.evidenceProvenance.decoderVersion='pump-trade-cpi-boundary-v7';r.evidence_type=r.evidence.type=r.evidence.evidenceProvenance.evidenceType='VERIFIED_SALE';Object.assign(r.evidence,{protocol:'pump_fun',protocolInstruction:'sellV1',settlementVerified:true,nativeTradeEventLayout:'complete_cashback_82dacacf',quoteMint:'So11111111111111111111111111111111111111112',quoteAmountRaw:'9007199254740993',nativeCashbackEvidence:{recipient,amountRaw:'9007199254740995',verification:'canonical_user_volume_accumulator_and_exact_lamport_residual',economicOwnershipEstablished:false,withdrawalAvailabilityEstablished:false}});return r;}
 const original=cashback(),saved=structuredClone(original),restored=restoreCreatorArchiveRows([original],{mint,creator,now})[0];assert.equal(restored.independentlyVerified,true);assert.deepEqual(restored.nativeCashbackEvidence,saved.evidence.nativeCashbackEvidence);assert.equal(restored.quoteAmountRaw,saved.evidence.quoteAmountRaw);assert.deepEqual(original,saved);
 for(const mutate of [r=>r.evidence.nativeCashbackEvidence.recipient='11111111111111111111111111111111',r=>r.evidence.nativeCashbackEvidence.amountRaw='0',r=>r.evidence.nativeCashbackEvidence.amountRaw='18446744073709551616',r=>r.evidence.nativeCashbackEvidence.economicOwnershipEstablished=true,r=>r.evidence.nativeCashbackEvidence.withdrawalAvailabilityEstablished=true,r=>r.evidence.nativeCashbackEvidence.verification='asserted',r=>r.evidence.protocol='pump_amm',r=>r.evidence.quoteMint=mint,r=>r.evidence.nativeTradeEventLayout='unsupported',r=>{r.evidence_type=r.evidence.type=r.evidence.evidenceProvenance.evidenceType='PURCHASE';}]){const r=cashback();mutate(r);assert.equal(restoreCreatorArchiveRows([r],{mint,creator,now})[0].archiveQuarantined,true);}
});
test('service-only archive lookup pins runtime/mint/creator, text casts exact integers and finite limit',async()=>{
 let requested;
 const store=createTokenInvestigationStore({env:{SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture'},now:()=>now,fetchImpl:async(url,init)=>{requested={url,init};return Response.json([row()]);}});
 assert.equal((await store.readCreatorEvents(mint,creator))[0].amountRaw,'9007199254740993');
 const u=new URL(requested.url);assert.equal(u.searchParams.get('namespace'),'eq.runtime');assert.equal(u.searchParams.get('mint'),'eq.'+mint);assert.equal(u.searchParams.get('creator'),'eq.'+creator);assert.equal(u.searchParams.get('limit'),'513');assert.match(u.searchParams.get('select'),/amount_raw::text,slot::text/);assert.equal(requested.init.headers.authorization,'Bearer fixture');
 await assert.rejects(store.readCreatorEvents('bad&namespace=eq.runtime',creator),/IDENTITY/);
});

test('v10 archives retain terminal token-account rent separately and quarantine malformed refund proofs',()=>{
 function rent(){const r=row();r.decoder_version=r.evidence.decoderVersion=r.evidence.evidenceProvenance.decoderVersion='pump-trade-cpi-boundary-v10';r.evidence_type=r.evidence.type=r.evidence.evidenceProvenance.evidenceType='VERIFIED_SALE';Object.assign(r.evidence,{protocol:'pump_fun',protocolInstruction:'sellV1',settlementVerified:true,tokenProgram:'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',quoteMint:'So11111111111111111111111111111111111111112',quoteAmountRaw:'870',quoteSettlement:'native_sol_direct_program_payout_reconciled',nativeTokenAccountRentRefundEvidence:[{account:PublicKey.unique().toBase58(),mint,authority:creator,tokenProgram:'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',lamportsRaw:'2039280',verification:'terminal_canonical_token_close_and_exact_zero_token_balance',economicConsideration:false}]});return r;}
 const original=rent(),copy=structuredClone(original),restored=restoreCreatorArchiveRows([original],{mint,creator,now})[0];assert.equal(restored.independentlyVerified,true);assert.equal(restored.quoteAmountRaw,'870');assert.deepEqual(restored.nativeTokenAccountRentRefundEvidence,copy.evidence.nativeTokenAccountRentRefundEvidence);assert.deepEqual(original,copy);
 for(const mutate of [r=>r.evidence.nativeTokenAccountRentRefundEvidence=[],r=>r.evidence.nativeTokenAccountRentRefundEvidence.push(structuredClone(r.evidence.nativeTokenAccountRentRefundEvidence[0])),r=>r.evidence.nativeTokenAccountRentRefundEvidence[0].mint='11111111111111111111111111111111',r=>r.evidence.nativeTokenAccountRentRefundEvidence[0].authority='11111111111111111111111111111111',r=>r.evidence.nativeTokenAccountRentRefundEvidence[0].account='invalid',r=>r.evidence.nativeTokenAccountRentRefundEvidence[0].tokenProgram='11111111111111111111111111111111',r=>r.evidence.nativeTokenAccountRentRefundEvidence[0].lamportsRaw='18446744073709551616',r=>r.evidence.nativeTokenAccountRentRefundEvidence[0].economicConsideration=true,r=>r.evidence.nativeTokenAccountRentRefundEvidence[0].verification='asserted',r=>r.evidence.quoteSettlement='native_sol_system_transfers',r=>r.evidence.protocol='pump_amm']){const r=rent();mutate(r);assert.equal(restoreCreatorArchiveRows([r],{mint,creator,now})[0].archiveQuarantined,true);}
 for(const version of ['v7','v8','v9','v10']){const r=rent();delete r.evidence.nativeTokenAccountRentRefundEvidence;r.decoder_version=r.evidence.decoderVersion=r.evidence.evidenceProvenance.decoderVersion='pump-trade-cpi-boundary-'+version;assert.equal(restoreCreatorArchiveRows([r],{mint,creator,now})[0].independentlyVerified,true);}
});
test('archive transport bounds streamed bytes and cancels oversized response bodies',async()=>{
 let cancelled=false;
 const store=createTokenInvestigationStore({env:{SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture'},fetchImpl:async()=>new Response(new ReadableStream({pull(c){c.enqueue(new Uint8Array(196609));},cancel(){cancelled=true;}}))});
 await assert.rejects(store.readCreatorEvents(mint,creator),/BOUND/);assert.equal(cancelled,true);
});
test('archive cancellation before transport or during a stalled body fails closed',async()=>{
 let calls=0,cancelled=false;
 const controller=new AbortController();controller.abort();
 const early=createTokenInvestigationStore({env:{SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture'},fetchImpl:async()=>{calls++;return Response.json([]);}});
 await assert.rejects(early.readCreatorEvents(mint,creator,{signal:controller.signal}),{name:'AbortError'});assert.equal(calls,0);
 const late=new AbortController();
 const stalled=createTokenInvestigationStore({env:{SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture'},fetchImpl:async()=>new Response(new ReadableStream({start(){setTimeout(()=>late.abort(),5);},cancel(){cancelled=true;}}))});
 await assert.rejects(stalled.readCreatorEvents(mint,creator,{signal:late.signal}),{name:'AbortError'});assert.equal(cancelled,true);
});
const rpc=async(method,params)=>{if(method==='getTransactionsForAddress')return {data:params[0]===mint?[launch]:[],paginationToken:null};if(method==='getSignaturesForAddress')return [];if(method==='getTokenAccountsByOwner')return {value:[],context:{slot:launch.slot}};if(method==='getTokenLargestAccounts')return {context:{slot:launch.slot},value:[]};if(method==='getMultipleAccounts')return {context:{slot:launch.slot},value:[]};throw Error('unavailable');};
test('normal mint-only core restores archive only after creator proof, survives total snapshot eviction and preserves incomplete history',async()=>{
 const calls=[],out=await investigateToken({mint,rpc,now:()=>now,previousObservation:null,loadCreatorEvents:async(m,c)=>{calls.push([m,c]);return restoreCreatorArchiveRows([row()],{mint:m,creator:c,now});}});
 assert.deepEqual(calls,[[mint,creator]]);assert.ok(out.creator.events.some(e=>e.signature==='4'.repeat(88)));assert.equal(out.creatorArchiveRestoration.status,'runtime_archive_restored');assert.equal(out.historyComplete,false);assert.ok(out.execution.requests<=18);
});
test('unproved creator cannot read archive and an unavailable archive never fabricates events',async()=>{
 let calls=0;const unknown=await investigateToken({mint:'11111111111111111111111111111111',now:()=>now,rpc:async(method)=>method==='getTransactionsForAddress'?{data:[]}:{value:[]},loadCreatorEvents:async()=>{calls++;return [row().evidence];}});assert.equal(calls,0);assert.equal(unknown.creator.creator,undefined);
 const out=await investigateToken({mint,rpc,now:()=>now,loadCreatorEvents:async()=>{throw Error('unavailable');}});assert.equal(out.creatorArchiveRestoration.status,'archive_restore_unavailable_or_invalid');assert.ok(out.execution.failures.some(f=>f.producer==='creator_archive'));assert.ok(!out.creator.events.some(e=>e.signature==='4'.repeat(88)));
});

test('obsolete archive hints autonomously fetch two receipts and rotate continuation without raw cache',async()=>{
 const rows=['5','6','7','8','9'].map(c=>{const r=row('10');r.signature=c.repeat(88);r.instruction_id=r.signature+':2:outer';r.decoder_version='signed-token-transfer-boundary-v1';r.evidence={...r.evidence,signature:r.signature,decoderVersion:r.decoder_version,evidenceProvenance:{...r.evidence.evidenceProvenance,transactionSignature:r.signature,instructionIdentifier:r.instruction_id,decoderVersion:r.decoder_version}};return r;});
 const calls=[],transport=async(method,params)=>{if(method==='getTransaction'){calls.push(params[0]);return null;}return rpc(method,params);};
 const loadCreatorEvents=async(m,c)=>restoreCreatorArchiveRows(rows,{mint:m,creator:c,now});
 const first=await investigateToken({mint,rpc:transport,loadCreatorEvents,now:()=>now});assert.deepEqual(calls,rows.slice(0,2).map(r=>r.signature));assert.equal(first.creatorArchiveRevalidation.pendingTransactions,5);assert.ok(first.execution.requests<=18);assert.equal(first.adaptiveCreator.paginationRemaining,true);
 calls.length=0;const next=await investigateToken({mint,rpc:transport,loadCreatorEvents,now:()=>now,previousObservation:{...first,transactionCache:[]}});assert.deepEqual(calls,rows.slice(2,4).map(r=>r.signature));assert.ok(next.execution.requests<=18);assert.equal(next.creatorArchiveRevalidation.attemptedTransactions,2);
 const {publicTokenObservation}=await import('../lib/tokenInvestigationStore.mjs');assert.equal(publicTokenObservation(next).creatorArchiveRevalidationCheckpoint,undefined);
});

test('core never rewrites retained obsolete slot/provenance before comparing a freshly decoded signed receipt',async()=>{
 const {Keypair,Transaction,TransactionInstruction}=await import('@solana/web3.js'),{encodeBase58Bytes}=await import('../lib/pumpFunCreation.mjs'),{verifyCreatorDirectMovement}=await import('../lib/creatorDirectMovement.mjs');
 const sender=Keypair.generate(),source=Keypair.generate().publicKey,destination=Keypair.generate().publicKey,program=launch.meta.postTokenBalances.find(row=>row.mint===mint)?.programId||'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',data=Buffer.alloc(10);data[0]=12;data.writeBigUInt64LE(10n,1);data[9]=6;
 const signed=new Transaction({feePayer:sender.publicKey,recentBlockhash:Keypair.generate().publicKey.toBase58()}).add(new TransactionInstruction({programId:new PublicKey(program),keys:[{pubkey:source,isSigner:false,isWritable:true},{pubkey:new PublicKey(mint),isSigner:false,isWritable:false},{pubkey:destination,isSigner:false,isWritable:true},{pubkey:sender.publicKey,isSigner:true,isWritable:false}],data}));signed.sign(sender);const message=signed.compileMessage(),keys=message.accountKeys.map((key,i)=>({pubkey:key.toBase58(),signer:i<message.header.numRequiredSignatures,writable:message.isAccountWritable(i),source:'transaction'})),sig=encodeBase58Bytes(signed.signature),index=key=>keys.findIndex(row=>row.pubkey===key.toBase58()),row=(account,owner,amount)=>({accountIndex:index(account),mint,owner,programId:program,uiTokenAmount:{amount,decimals:6}}),tx={version:'legacy',slot:launch.slot+1,blockTime:launch.blockTime+1,transaction:{signatures:[sig],message:{accountKeys:keys,recentBlockhash:message.recentBlockhash,instructions:[{programId:program,parsed:{type:'transferChecked',info:{source:source.toBase58(),destination:destination.toBase58(),mint,authority:sender.publicKey.toBase58(),tokenAmount:{amount:'10',decimals:6}}}}]}},meta:{err:null,fee:5000,preBalances:keys.map((_,i)=>i===0?100000:2000000),postBalances:keys.map((_,i)=>i===0?95000:2000000),preTokenBalances:[row(source,sender.publicKey.toBase58(),'100'),row(destination,creator,'0')],postTokenBalances:[row(source,sender.publicKey.toBase58(),'90'),row(destination,creator,'10')],innerInstructions:[]}};
 const current=verifyCreatorDirectMovement({mint,creator,signature:sig,transaction:tx});assert.equal(current?.signatureVerified,true);
 const prior={...current,slot:tx.slot+99,decoderVersion:'bounded-creator-proof-pipeline-v10',evidenceProvenance:{retrievedThisPass:true,slot:tx.slot+99,sourceProvider:'original-provider',observedAt:'2020-01-01T00:00:00Z'}},saved=structuredClone(prior),transport=async(method,params)=>method==='getTransactionsForAddress'?{data:params[0]===mint?[launch]:[tx],paginationToken:null}:rpc(method,params);
 for(const loadCreatorEvents of [async()=>[],async()=>{throw Error('archive unavailable');}]){const result=await investigateToken({mint,rpc:transport,now:()=>now,loadCreatorEvents,previousObservation:{mint,creator:{creator,events:[prior]}}});const old=result.creator.events.find(event=>event.slot===saved.slot);assert.ok(old);assert.equal(old.archiveQuarantineReason,'obsolete_producer');assert.deepEqual(old.evidenceProvenance,{...saved.evidenceProvenance,retrievedThisPass:false});assert.equal(summarizeCreatorAcquisitionLedger({mint,creator,events:result.creator.events.filter(event=>event.signature===sig)}).acceptedCount,0);assert.ok(result.creator.events.some(event=>event.slot===tx.slot&&event.signatureVerified===true));}
 const quiet=await investigateToken({mint,rpc,now:()=>now,loadCreatorEvents:async()=>[],previousObservation:{mint,creator:{creator,events:[prior]}}});assert.equal(summarizeCreatorAcquisitionLedger({mint,creator,events:quiet.creator.events.filter(event=>event.signature===sig)}).acceptedCount,0);assert.ok(quiet.creator.events.some(event=>event.signature===sig&&event.archiveQuarantined===true));
 assert.deepEqual(prior,saved);
});

test('normal own-observation obsolete hints survive empty archive and cache eviction without starving bounded continuation',async()=>{
 const hints=['4','5','6','7','8'].map(c=>{const e=row().evidence;return {...e,signature:c.repeat(88),decoderVersion:'old-version',evidenceProvenance:undefined,independentlyVerified:false,archiveQuarantined:true,archiveQuarantineReason:'obsolete_producer'};});
 const calls=[],transport=async(method,params)=>{if(method==='getTransaction'){calls.push(params[0]);return null;}if(method==='getTransactionsForAddress'&&params[0]!==mint)return {data:[],paginationToken:'next-window'};return rpc(method,params);};
 const previous={mint,creator:{creator,events:hints},observedAt:new Date(now).toISOString(),historicalEvidenceProvenance:{source:'admitted_finalized_rpc',immutableReceiptsRevalidated:true},transactionCache:[]};
 const first=await investigateToken({mint,rpc:transport,loadCreatorEvents:async()=>[],now:()=>now,previousObservation:previous});assert.deepEqual(calls,hints.slice(0,2).map(e=>e.signature));assert.equal(first.creatorArchiveRevalidation.selectedTransactions,2);assert.equal(first.creatorArchiveRevalidation.attemptedTransactions,2);assert.ok(first.execution.requests<=18);assert.ok(first.creator.events.filter(e=>hints.some(h=>h.signature===e.signature)).every(e=>e.archiveQuarantined));
 calls.length=0;const second=await investigateToken({mint,rpc:transport,loadCreatorEvents:async()=>[],now:()=>now,previousObservation:{...first,transactionCache:[]}});assert.deepEqual(calls,hints.slice(2,4).map(e=>e.signature));assert.ok(second.execution.requests<=18);assert.equal(second.creatorArchiveRevalidation.pendingTransactions,5);
});
