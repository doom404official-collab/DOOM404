import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {restoreCreatorArchiveRows} from '../lib/creatorArchiveRestore.mjs';
import {createTokenInvestigationStore} from '../lib/tokenInvestigationStore.mjs';
import {summarizeCreatorAcquisitionLedger} from '../lib/creatorAcquisitionLedger.mjs';
import {verifyBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';
import {investigateToken} from '../lib/boundedTokenInvestigation.mjs';
const mint='9hjBLBrc7WZW2H8UQvBAvG5WiTZotXUv2Bdcn4f4pump';
const fixtureRoot=new URL('../docs/forensic-ri76-90/',import.meta.url);const launch=JSON.parse(fs.readFileSync(new URL('dcty-origin.json',fixtureRoot))).response.result;const history=fs.readdirSync(fixtureRoot).filter(n=>/^dcty-history-\d+\.json$/.test(n)).map(n=>JSON.parse(fs.readFileSync(new URL(n,fixtureRoot))).response.result).sort((a,b)=>a.slot-b.slot);
const creator=verifyBoundedCreatorOrigin(launch,mint).creator,now=Date.parse('2026-11-29T10:00:00Z');
function row(amount='9007199254740993'){
 const signature='4'.repeat(88),observedAt='2026-11-28T12:00:00Z';
 const e={mint,creator,signature,instructionIndex:2,innerInstructionIndex:null,type:'EXTERNAL_RECEIPT',amountRaw:amount,timestamp:1,slot:25,independentlyVerified:true,instructionVerified:true,signatureVerified:true,decoderVersion:'signed-token-transfer-boundary-v2',verificationStatus:'verified_instruction_and_balance_evidence',evidenceProvenance:{mint,evidenceType:'EXTERNAL_RECEIPT',transactionSignature:signature,instructionIdentifier:signature+':2:outer',amountRaw:amount,slot:25,decoderVersion:'signed-token-transfer-boundary-v2',sourceProvider:'helius',sourceMethod:'getTransactionsForAddress',observedAt,attributionBasis:'verified_protocol_creator',retrievedThisPass:true,historyComplete:false}};
 return {namespace:'runtime',mint,creator,signature,instruction_id:e.evidenceProvenance.instructionIdentifier,evidence_type:e.type,decoder_version:e.decoderVersion,amount_raw:amount,slot:'25',source_provider:'helius',observed_at:observedAt,attribution_basis:e.evidenceProvenance.attributionBasis,verification_status:e.verificationStatus,evidence:e};
}

import {restoreTokenIssuanceArchiveRows} from '../lib/tokenFactArchiveRestore.mjs';
import {PublicKey} from '@solana/web3.js';
const addr=n=>new PublicKey(new Uint8Array(32).fill(n)).toBase58();
const archive=[];
for(let n=0;n<512;n++){
 const r=row('1000'),sig=addr(n%250+1)+addr(Math.floor(n/250)+1);r.signature=r.evidence.signature=sig;r.instruction_id=r.evidence.evidenceProvenance.instructionIdentifier=sig+':2:outer';r.evidence.evidenceProvenance.transactionSignature=sig;
 Object.assign(r.evidence,{sourceTokenAccount:addr(20),destinationTokenAccount:addr(21),tokenProgram:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',decimals:6,acquisitionMechanism:'direct_incoming_transfer'});
 if(Buffer.byteLength(JSON.stringify([...archive,r]))>196608)break;archive.push(r);
}
const issuanceRows=[];
for(let n=0;n<160;n++){
 const signature=addr(n%250+1)+addr(4),destination=addr(n%200+1),authority=addr(22),owner=addr(23),observedAt='2026-11-28T12:00:00Z';
 const e={mint,signature,instructionIndex:0,innerInstructionIndex:null,slot:25,timestamp:1,evidenceType:'token_issuance',type:'TOKEN_ISSUANCE',amountRaw:'1000',decimals:6,tokenProgram:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',destinationTokenAccount:destination,observedMintAuthority:authority,authorityRole:'mint_instruction_authority',authorityAuthorization:'direct_transaction_signer',recipientAuthorityAtTransaction:owner,allocationBalanceVerified:true,balanceBeforeRaw:'0',balanceAfterRaw:'1000',tokenProgramBinding:'instruction_and_explicit_balance_metadata',verificationStatus:'verified_instruction_and_destination_balance',instructionVerified:true,economicCreatorEstablished:false,issuerIdentityEstablished:false,beneficialOwnershipEstablished:false,decoderVersion:'direct-token-issuance-facts-v1',sourceProvider:'helius',sourceMethod:'getTransactionsForAddress',observedAt,historyComplete:false};
 const r={namespace:'runtime',candidate_sha:'',mint,signature,instruction_id:signature+':0:outer',evidence_type:e.evidenceType,decoder_version:e.decoderVersion,amount_raw:e.amountRaw,slot:'25',block_timestamp:'1',subject_token_account:destination,origin_signature:null,token_program:e.tokenProgram,source_provider:e.sourceProvider,source_method:e.sourceMethod,observed_at:e.observedAt,attribution_basis:'direct_token_issuance_instruction_no_creator_inference',verification_status:e.verificationStatus,evidence:e};
 if(Buffer.byteLength(JSON.stringify([...issuanceRows,r]))>196608)break;issuanceRows.push(r);
}
const rpc=async(method,params)=>{if(method==='getTransactionsForAddress'){if(params[0]===mint)return {data:[launch],paginationToken:null};const offset=Number(params[1].paginationToken||0);return {data:history.slice(offset,offset+12),paginationToken:offset+12<history.length?String(offset+12):null};}if(method==='getSignaturesForAddress')return [];if(method==='getTokenAccountsByOwner')return {value:[],context:{slot:launch.slot}};if(method==='getTokenLargestAccounts')return {context:{slot:launch.slot},value:[]};if(method==='getMultipleAccounts')return {context:{slot:launch.slot},value:[]};throw Error('unavailable');};

const materialRows=[];
for(let n=0;n<16;n++){
 const r=row('1000'),e=r.evidence,sig=addr(n+1)+addr(9),sourceTokenAccount=addr(30),destinationTokenAccount=addr(n+40),recipientAuthorityAtTransfer=addr(60),decoderVersion='material-transfer-target-v1';
 Object.assign(e,{signature:sig,type:'EXTERNAL_TRANSFER_OUT',slot:25,sourceTokenAccount,destinationTokenAccount,tokenProgram:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',decimals:6,decoderVersion,materialTargetProofVerified:true});Object.assign(e.evidenceProvenance,{transactionSignature:sig,instructionIdentifier:sig+':2:outer',decoderVersion,evidenceType:e.type});
 const f={mint,creator,signature:e.signature,instructionIndex:e.instructionIndex,innerInstructionIndex:e.innerInstructionIndex,slot:e.slot,timestamp:e.timestamp,amountRaw:e.amountRaw,sourceTokenAccount,destinationTokenAccount,tokenProgram:e.tokenProgram,decimals:6,decoderVersion,sourceEvent:e,evidenceType:'material_transfer_target',verificationStatus:'verified_material_transfer_target',supplyRawAtObservation:'10000',recipientAuthorityAtTransfer,classification:'verified_external_transfer',saleEstablished:false,recipientCreatorControlEstablished:false,sourceProvider:e.evidenceProvenance.sourceProvider,sourceMethod:e.evidenceProvenance.sourceMethod,observedAt:e.evidenceProvenance.observedAt,historyComplete:false};
 materialRows.push({namespace:'runtime',candidate_sha:'',mint,signature:sig,instruction_id:sig+':2:outer',decoder_version:decoderVersion,evidence_type:'material_transfer_target',amount_raw:f.amountRaw,slot:'25',block_timestamp:'1',subject_token_account:destinationTokenAccount,origin_signature:sig,token_program:f.tokenProgram,source_provider:f.sourceProvider,source_method:f.sourceMethod,observed_at:f.observedAt,attribution_basis:'verified_original_material_transfer_target_no_ownership_inference',verification_status:'verified_material_transfer_target:'+ 'a'.repeat(32),evidence:f});
}
const {restoreMaterialTargetRows}=await import('../lib/materialTargetArchive.mjs');
const material=restoreMaterialTargetRows(materialRows,{mint,creator,now});


import {boundRestoredArchiveObservation,INVESTIGATION_OBSERVATION_BYTES,postgresJsonbTextBytes,creatorArchiveSemanticKey,issuanceArchiveSemanticKey} from '../lib/restoredArchiveProjection.mjs';
const serialized=x=>Buffer.byteLength(JSON.stringify(x)),identity=e=>[e.signature,e.instructionIndex,e.innerInstructionIndex??null,e.type,e.amountRaw].join(':');
test('dense separately bounded archives cannot overflow CAS or hide newly recovered evidence',async()=>{
 assert.ok(serialized(archive)<=196608);assert.ok(serialized(issuanceRows)<=196608);assert.ok(serialized(materialRows)<=196608);
 const fresh=await investigateToken({mint,rpc,now:()=>now});
 const dense=await investigateToken({mint,rpc,now:()=>now,loadMaterialTargets:async()=>material,loadCreatorEvents:async()=>restoreCreatorArchiveRows(archive,{mint,creator,now}),loadIssuanceFacts:async()=>restoreTokenIssuanceArchiveRows(issuanceRows,{mint,now})});
 assert.ok(dense.archiveViewRetention.originalBytes>INVESTIGATION_OBSERVATION_BYTES);assert.ok(postgresJsonbTextBytes(dense)<=INVESTIGATION_OBSERVATION_BYTES);
 assert.equal(dense.archiveViewRetention.freshEvidenceOmitted,false);assert.equal(dense.archiveViewRetention.immutableArchiveUnchanged,true);assert.ok(dense.archiveViewRetention.omittedCreatorEvents>0);
 const observed=new Set(dense.creator.events.map(identity));for(const event of fresh.creator.events)assert.ok(observed.has(identity(event)),'fresh instruction was omitted');
 assert.equal(dense.creator.events.filter(e=>e.acquisitionMechanism==='protocol_holder_reward_distribution').length,26);
 const ledger=summarizeCreatorAcquisitionLedger({mint,creator,events:dense.creator.events});assert.equal(dense.creator.behaviourV2.ledger.acceptedCount,ledger.acceptedCount);assert.equal(dense.creator.behaviourV2.totalAcquiredRaw,ledger.totalAcquiredRaw);assert.equal(dense.historyComplete,false);
 assert.equal(archive.length,94);assert.equal(issuanceRows.length,93);assert.equal(materialRows.length,16);
});
test('complete conflict checking precedes omission and rejected instruction variants remain quarantined',()=>{
 const restored=restoreCreatorArchiveRows(archive.slice(0,8),{mint,creator,now});const bad={...restored[0],amountRaw:'999',evidenceProvenance:{...restored[0].evidenceProvenance,amountRaw:'999'}};
 const original={mint,creator:{creator,events:[...restored,bad],behaviourV2:{}},padding:'x'.repeat(250000),historyComplete:false};const saved=structuredClone(original);
 const out=boundRestoredArchiveObservation(original,{archivedCreatorEventKeys:new Set(restored.map(creatorArchiveSemanticKey))});const conflict=out.creator.events.filter(e=>e.signature===bad.signature);assert.equal(conflict.length,2);
 const ledger=summarizeCreatorAcquisitionLedger({mint,creator,events:out.creator.events});assert.ok(ledger.rejected.some(r=>r.reason==='CONFLICTING_DUPLICATE'));assert.deepEqual(original,saved);assert.ok(postgresJsonbTextBytes(out)<=INVESTIGATION_OBSERVATION_BYTES);
});
test('archive issuance omission keeps entire transaction groups and does not modify archived facts',()=>{
 const facts=restoreTokenIssuanceArchiveRows(issuanceRows.slice(0,4),{mint,now}).groups.flat(),original={mint,tokenIssuanceEvidence:{schemaVersion:1,mint,facts,historyComplete:false,creatorIdentityInferred:false},padding:'x'.repeat(260000),historyComplete:false};const saved=structuredClone(original);
 const out=boundRestoredArchiveObservation(original,{archivedIssuanceFactKeys:new Set(facts.map(issuanceArchiveSemanticKey))});assert.ok(out.archiveViewRetention.omittedIssuanceTransactions>0);assert.ok(postgresJsonbTextBytes(out)<=INVESTIGATION_OBSERVATION_BYTES);assert.deepEqual(original,saved);
 for(const signature of new Set(facts.map(e=>e.signature))){const before=facts.filter(e=>e.signature===signature).length,after=out.tokenIssuanceEvidence.facts.filter(e=>e.signature===signature).length;assert.ok(after===0||after===before);}
});
test('fresh receipt-backed evidence and unarchived state never disappear to manufacture a successful save',()=>{
 const event=restoreCreatorArchiveRows(archive.slice(0,1),{mint,creator,now})[0],original={mint,creator:{creator,events:[event]},padding:'x'.repeat(262000)};const saved=structuredClone(original);
 assert.throws(()=>boundRestoredArchiveObservation(original,{protectedSignatures:new Set([event.signature])}),/OBSERVATION_BOUND/);assert.deepEqual(original,saved);
 const fresh={...event,evidenceProvenance:{...event.evidenceProvenance,restoredFrom:undefined}};assert.throws(()=>boundRestoredArchiveObservation({...original,creator:{creator,events:[fresh]}}),/OBSERVATION_BOUND/);
});

test('CAS measurement includes PostgreSQL jsonb separators and expanded numbers',()=>{const value={a:[1,1e-8,1e21],b:'two: words, here'};assert.equal(postgresJsonbTextBytes(value),Buffer.byteLength('{\"a\": [1, 0.00000001, 1000000000000000000000], \"b\": \"two: words, here\"}'));assert.ok(postgresJsonbTextBytes(value)>serialized(value));});

test('warm deduplication of an unmarked prior event still recognizes exact validated archived evidence',async()=>{
 const previousObservation={mint,creator:{creator,events:archive.map(r=>structuredClone(r.evidence))},transactionCache:[launch]},saved=structuredClone(previousObservation);
 const dense=await investigateToken({mint,rpc,now:()=>now,previousObservation,loadMaterialTargets:async()=>material,loadCreatorEvents:async()=>restoreCreatorArchiveRows(archive,{mint,creator,now}),loadIssuanceFacts:async()=>restoreTokenIssuanceArchiveRows(issuanceRows,{mint,now})});
 assert.ok(postgresJsonbTextBytes(dense)<=INVESTIGATION_OBSERVATION_BYTES);assert.ok(dense.archiveViewRetention.omittedCreatorEvents>0);assert.equal(dense.creator.events.filter(e=>e.acquisitionMechanism==='protocol_holder_reward_distribution').length,26);assert.deepEqual(previousObservation,saved);
});
test('archive semantic eligibility cannot authorize omission of a different amount or account proof',async()=>{
 const {creatorArchiveSemanticKey}=await import('../lib/restoredArchiveProjection.mjs');const verified=archive[0].evidence,changed={...verified,sourceTokenAccount:addr(99)};
 const original={mint,creator:{creator,events:[changed]},padding:'x'.repeat(262000)};
 assert.throws(()=>boundRestoredArchiveObservation(original,{archivedCreatorEventKeys:new Set([creatorArchiveSemanticKey(verified)])}),/OBSERVATION_BOUND/);
 assert.throws(()=>boundRestoredArchiveObservation({...original,creator:{creator,events:[{...verified,amountRaw:'999'}]}},{archivedCreatorEventKeys:new Set([creatorArchiveSemanticKey(verified)])}),/OBSERVATION_BOUND/);
});

test('an instruction-only archive cannot authorize dropping a stronger previous allocation proof with the same signature',()=>{
 const strong=restoreTokenIssuanceArchiveRows(issuanceRows.slice(0,4),{mint,now}).groups.flat(),weakRows=structuredClone(issuanceRows.slice(0,4));
 for(const r of weakRows){Object.assign(r.evidence,{allocationBalanceVerified:false,balanceBeforeRaw:null,balanceAfterRaw:null,recipientAuthorityAtTransaction:null,verificationStatus:'verified_finalized_instruction_only',tokenProgramBinding:'successful_canonical_token_instruction'});r.verification_status=r.evidence.verificationStatus;}
 const weak=restoreTokenIssuanceArchiveRows(weakRows,{mint,now}),original={mint,tokenIssuanceEvidence:{schemaVersion:1,mint,facts:strong,historyComplete:false,creatorIdentityInferred:false},padding:'x'.repeat(260000)},saved=structuredClone(original);
 assert.throws(()=>boundRestoredArchiveObservation(original,{archivedIssuanceFactKeys:new Set(weak.groups.flat().map(issuanceArchiveSemanticKey))}),/OBSERVATION_BOUND/);assert.deepEqual(original,saved);
});
test('exact archive coverage preserves richer escrow schedules and trade settlement evidence',()=>{
 const archived=restoreCreatorArchiveRows(archive.slice(0,1),{mint,creator,now})[0],keys=new Set([creatorArchiveSemanticKey(archived)]);
 for(const addition of [{historicalSchedule:{vestingStartTime:'1',cancelMode:2},escrowRecipientAtCreation:addr(90),escrowTokenAccount:addr(91),protocol:'JupiterLock'},{quoteMint:addr(92),quoteAmountRaw:'7',quoteDebitIncludingObservedFeesRaw:'9',quoteSettlement:'verified_quote_token_transfers',routerProgram:addr(93),targetBoundaryNetRaw:'1000'}]){
  const original={mint,creator:{creator,events:[{...archived,...addition}]},padding:'x'.repeat(262000)};
  assert.throws(()=>boundRestoredArchiveObservation(original,{archivedCreatorEventKeys:keys}),/OBSERVATION_BOUND/);
 }
 const reordered=Object.fromEntries(Object.entries(archived).reverse());assert.equal(creatorArchiveSemanticKey(archived),creatorArchiveSemanticKey(reordered));
});

test('dense archive projection preserves fresh Jupiter controls only on the exact unchanged historical target',async()=>{
 const {projectJupiterLockHistoricalAllocations}=await import('../lib/jupiterLockCreatorMovement.mjs');
 const events=restoreCreatorArchiveRows(archive.slice(0,8),{mint,creator,now}),deposit={...events[0],signature:addr(70)+addr(71),type:'ESCROW_DEPOSIT',protocol:'JupiterLock',decoderVersion:'jupiter-lock-v2-escrow-boundary-v1',escrowInstructionVerified:true,escrow:addr(72),escrowTokenAccount:addr(73),escrowBase:addr(74),escrowRecipientAtCreation:addr(75),historicalSchedule:{vestingStartTime:'1',cliffTime:'2',frequency:'3',cliffUnlockAmount:'1000',amountPerPeriod:'0',numberOfPeriod:'0',updateRecipientMode:0,cancelMode:0}};
 const historical=projectJupiterLockHistoricalAllocations({mint,creator,events:[deposit]})[0],current={...historical,currentStateVerified:true,remainingBalanceVerified:true,currentBalanceRaw:'700',currentObservation:{mint,creator,escrow:historical.escrow,tokenAccount:historical.tokenAccount,amountRaw:'700',slot:55,observedAt:'2026-11-29T10:00:00Z',currentAccountStateVerified:true},programUpgradeAuthorityVerified:true,upgradeControl:{programUpgradeAuthorityVerified:true,upgradeAuthority:addr(76),slot:55},limitations:['Current observed control scope.']};
 const original={mint,creator:{creator,events:[deposit,...events],behaviourV2:{}},jupiterLockAllocations:[current],padding:'x'.repeat(248000)},saved=structuredClone(original),keys=new Set(original.creator.events.map(creatorArchiveSemanticKey));
 const out=boundRestoredArchiveObservation(original,{archivedCreatorEventKeys:keys});assert.ok(postgresJsonbTextBytes(out)<=INVESTIGATION_OBSERVATION_BYTES);assert.equal(out.jupiterLockAllocations[0].currentStateVerified,true);assert.deepEqual(out.jupiterLockAllocations[0].currentObservation,current.currentObservation);assert.deepEqual(out.jupiterLockAllocations[0].upgradeControl,current.upgradeControl);assert.ok(out.creator.events.some(e=>e.signature===deposit.signature));assert.deepEqual(original,saved);
 const changed=structuredClone(original);changed.jupiterLockAllocations[0].tokenAccount=addr(77);const other=boundRestoredArchiveObservation(changed,{archivedCreatorEventKeys:keys});assert.equal(other.jupiterLockAllocations[0].currentStateVerified,false);assert.equal(other.jupiterLockAllocations[0].currentObservation,undefined);assert.equal(other.jupiterLockAllocations[0].upgradeControl,undefined);
 const tooLarge={...original,padding:'x'.repeat(262000),creator:{...original.creator,events:[deposit]}};assert.throws(()=>boundRestoredArchiveObservation(tooLarge,{archivedCreatorEventKeys:keys}),/OBSERVATION_BOUND/);
});
