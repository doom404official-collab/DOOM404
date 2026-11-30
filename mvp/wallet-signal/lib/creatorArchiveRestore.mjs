import {validLegacyDbcTradeContract} from './dbcLegacyTradeContract.mjs';
import {summarizeCreatorAcquisitionLedger} from './creatorAcquisitionLedger.mjs';
import {deduplicateCreatorEvents} from './creatorHistoryAccountingV1.mjs';
import {PublicKey} from '@solana/web3.js';
import {createHash} from 'node:crypto';

const address=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const signature=/^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
function validArchivedNativeCashback(event){
 if(event.nativeCashbackEvidence===undefined)return true;
 try{const proof=event.nativeCashbackEvidence;
  return event.type==='VERIFIED_SALE'&&event.protocol==='pump_fun'&&event.quoteMint==='So11111111111111111111111111111111111111112'&&['complete_cashback_82dacacf','buyback_prefix'].includes(event.nativeTradeEventLayout)&&typeof proof?.amountRaw==='string'&&/^[1-9][0-9]*$/.test(proof.amountRaw)&&BigInt(proof.amountRaw)<=18446744073709551615n&&proof.verification==='canonical_user_volume_accumulator_and_exact_lamport_residual'&&proof.economicOwnershipEstablished===false&&proof.withdrawalAvailabilityEstablished===false&&proof.recipient===PublicKey.findProgramAddressSync([Buffer.from('user_volume_accumulator'),new PublicKey(event.creator).toBuffer()],new PublicKey('6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'))[0].toBase58();
 }catch{return false;}
}
function validArchivedTokenAccountRentRefund(event){
 if(event.nativeTokenAccountRentRefundEvidence===undefined)return true;
 try{
  const proofs=event.nativeTokenAccountRentRefundEvidence,seen=new Set();
  if(event.type!=='VERIFIED_SALE'||event.protocol!=='pump_fun'||event.quoteMint!=='So11111111111111111111111111111111111111112'||event.quoteSettlement!=='native_sol_direct_program_payout_reconciled'||!Array.isArray(proofs)||proofs.length===0||proofs.length>256)return false;
  return proofs.every(proof=>{
   if(!proof||proof.mint!==event.mint||proof.authority!==event.creator||proof.tokenProgram!==event.tokenProgram||!['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(proof.tokenProgram)||typeof proof.account!=='string'||new PublicKey(proof.account).toBase58()!==proof.account||seen.has(proof.account)||typeof proof.lamportsRaw!=='string'||!/^(0|[1-9][0-9]*)$/.test(proof.lamportsRaw)||BigInt(proof.lamportsRaw)>18446744073709551615n||proof.verification!=='terminal_canonical_token_close_and_exact_zero_token_balance'||proof.economicConsideration!==false)return false;
   seen.add(proof.account);return true;
  });
 }catch{return false;}
}
function validDirectMintReceipt(event){
 try{
  const uint=value=>typeof value==='string'&&/^(0|[1-9][0-9]*)$/.test(value)&&BigInt(value)<=18446744073709551615n;
  return event.type==='DIRECT_MINT_RECEIPT'&&event.mintInstructionVerified===true&&event.mintAuthoritySignerObserved===true&&event.signatureVerified!==true&&event.purchaseVerified===false&&event.economicOwnershipEstablished===false&&['mintTo','mintToChecked'].includes(event.mintInstructionType)&&['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(event.tokenProgram)&&Number.isInteger(event.decimals)&&event.decimals>=0&&event.decimals<=255&&Number.isSafeInteger(event.slot)&&event.slot>=0&&[event.destinationTokenAccount,event.mintAuthority,event.destinationOwnerAtReceipt].every(value=>typeof value==='string'&&new PublicKey(value).toBase58()===value)&&event.destinationOwnerAtReceipt===event.creator&&uint(event.destinationBalanceBeforeRaw)&&uint(event.destinationBalanceAfterRaw)&&uint(event.amountRaw)&&BigInt(event.amountRaw)>0n&&BigInt(event.destinationBalanceAfterRaw)-BigInt(event.destinationBalanceBeforeRaw)===BigInt(event.amountRaw);
 }catch{return false;}
}
function validLaunchPurchase(event){
 try{
  const uint=value=>typeof value==='string'&&/^(0|[1-9][0-9]*)$/.test(value)&&BigInt(value)<=18446744073709551615n;
  return event.type==='PURCHASE'&&event.settlementVerified===true&&event.launchTransactionPurchaseVerified===true&&event.mintBindingVerified===true&&event.signatureVerified!==true&&event.economicOwnershipEstablished===false&&event.protocol==='pump_fun'&&event.protocolInstruction==='create_v2_exact_sol_launch_purchase'&&event.tokenProgram==='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'&&event.decimals===6&&Number.isSafeInteger(event.creationInstructionIndex)&&event.creationInstructionIndex>=0&&event.creationInstructionIndex<event.instructionIndex&&Number.isSafeInteger(event.slot)&&event.slot>=0&&[event.sourceTokenAccount,event.destinationTokenAccount].every(value=>typeof value==='string'&&new PublicKey(value).toBase58()===value)&&event.sourceTokenAccount!==event.destinationTokenAccount&&event.quoteMint==='So11111111111111111111111111111111111111112'&&event.quoteSettlement==='transaction_local_exact_sol_curve_payment'&&uint(event.quoteAmountRaw)&&BigInt(event.quoteAmountRaw)>0n&&uint(event.creatorNativeDebitRaw)&&BigInt(event.creatorNativeDebitRaw)>=BigInt(event.quoteAmountRaw)&&uint(event.mintedSupplyRaw)&&uint(event.amountRaw)&&BigInt(event.amountRaw)>0n&&BigInt(event.mintedSupplyRaw)>=BigInt(event.amountRaw)&&event.bothWalletsAttributed===false;
 }catch{return false;}
}
// Only current producer contracts may be restored without their raw receipt.
// The generic historical pipeline tag is not a sufficient proof version.
const currentProducer=e=>({
 'meteora-dbc-legacy-two-event-exact-in-v1':()=>validLegacyDbcTradeContract(e),
 'pump-create-v2-exact-sol-transaction-local-v1':()=>validLaunchPurchase(e),
 'creator-direct-mint-receipt-v1':()=>validDirectMintReceipt(e),
 'meteora-dbc-direct-exact-in-quote-fee-v1':()=>['PURCHASE','VERIFIED_SALE'].includes(e.type)&&e.settlementVerified===true&&e.protocol==='meteora_dbc'&&e.protocolInstruction==='swap',
 'meteora-dbc-direct-exact-in-quote-fee-v2':()=>['PURCHASE','VERIFIED_SALE'].includes(e.type)&&e.settlementVerified===true&&e.protocol==='meteora_dbc'&&e.protocolInstruction==='swap',
 'jupiter-lock-v2-escrow-boundary-v1':()=>['ESCROW_DEPOSIT','ESCROW_WITHDRAWAL'].includes(e.type)&&e.escrowInstructionVerified===true&&e.protocol==='JupiterLock',
 'material-transfer-target-v1':()=>e.type==='EXTERNAL_TRANSFER_OUT'&&e.materialTargetProofVerified===true,
 'signed-token-transfer-boundary-v3':()=>['EXTERNAL_RECEIPT','EXTERNAL_TRANSFER_OUT'].includes(e.type)&&e.signatureVerified===true,
 'signed-token-transfer-boundary-v2':()=>['EXTERNAL_RECEIPT','EXTERNAL_TRANSFER_OUT'].includes(e.type)&&e.signatureVerified===true,
 'signed-token-burn-boundary-v3':()=>e.type==='VERIFIED_BURN'&&e.signatureVerified===true,
 'pump-trade-cpi-boundary-v10':()=>['PURCHASE','VERIFIED_SALE'].includes(e.type)&&e.settlementVerified===true&&validArchivedNativeCashback(e)&&validArchivedTokenAccountRentRefund(e),
 'pump-trade-cpi-boundary-v9':()=>['PURCHASE','VERIFIED_SALE'].includes(e.type)&&e.settlementVerified===true&&validArchivedNativeCashback(e),
 'pump-trade-cpi-boundary-v8':()=>['PURCHASE','VERIFIED_SALE'].includes(e.type)&&e.settlementVerified===true&&validArchivedNativeCashback(e),
 'pump-trade-cpi-boundary-v7':()=>['PURCHASE','VERIFIED_SALE'].includes(e.type)&&e.settlementVerified===true&&validArchivedNativeCashback(e),
 'pump-trade-cpi-boundary-v6':()=>['PURCHASE','VERIFIED_SALE'].includes(e.type)&&e.settlementVerified===true,
 'pump-trade-cpi-boundary-v5':()=>['PURCHASE','VERIFIED_SALE'].includes(e.type)&&e.settlementVerified===true,
 'launchlab-economic-boundary-v1':()=>['PURCHASE','VERIFIED_SALE'].includes(e.type),
 'pump-holder-reward-receipt-v1':()=>e.type==='EXTERNAL_RECEIPT'&&e.acquisitionMechanism==='protocol_holder_reward_distribution',
 'streamflow-sender-boundary-v1':()=>e.type==='EXTERNAL_TRANSFER_OUT'&&['vesting_escrow_deposit','protocol_fee'].includes(e.transferMechanism)
}[e.decoderVersion]?.()===true);
/** Service-only runtime facts supplement a newly proved creator identity.
 * Archive rows never establish attribution, current balances or completeness.
 * Reject the whole bounded read on overflow: cutting an instruction's variants
 * could conceal a conflicting assertion located beyond the read boundary. */
export function restoreCreatorArchiveRows(rows,{mint,creator,now=Date.now()}={}){
 if(!address.test(mint||'')||!address.test(creator||'')||!Array.isArray(rows)||rows.length>512||Buffer.byteLength(JSON.stringify(rows))>196608)throw Error('CREATOR_ARCHIVE_BOUND_EXCEEDED');
 const events=[];
 for(const row of rows){
  const e=row?.evidence,p=e?.evidenceProvenance;
  const id=e?.signature+':'+e?.instructionIndex+':'+String(e?.innerInstructionIndex??'outer');
  if(row?.namespace!=='runtime'||row.mint!==mint||row.creator!==creator||e?.mint!==mint||e?.creator!==creator||!signature.test(e?.signature||'')||row.signature!==e.signature||row.instruction_id!==id||p?.instructionIdentifier!==id||p?.transactionSignature!==e.signature||p?.mint!==mint||row.evidence_type!==e.type||p?.evidenceType!==e.type||row.decoder_version!==p?.decoderVersion||e.decoderVersion!==p?.decoderVersion||typeof p?.decoderVersion!=='string'||!p.decoderVersion||row.source_provider!==p?.sourceProvider||typeof p?.sourceMethod!=='string'||!p.sourceMethod||row.attribution_basis!==p?.attributionBasis||!p.attributionBasis||row.verification_status!==e.verificationStatus||e.verificationStatus!=='verified_instruction_and_balance_evidence'||typeof e.amountRaw!=='string'||! /^(0|[1-9][0-9]*)$/.test(e.amountRaw)||BigInt(e.amountRaw)>18446744073709551615n||String(row.amount_raw)!==e.amountRaw||p.amountRaw!==e.amountRaw||!Number.isSafeInteger(p.slot)||p.slot<0||String(row.slot)!==String(p.slot)||e.slot!==p.slot||!Number.isFinite(Date.parse(p.observedAt))||Date.parse(p.observedAt)>now+5000||Date.parse(row.observed_at)!==Date.parse(p.observedAt)||e.timestamp>Math.floor(now/1000)||summarizeCreatorAcquisitionLedger({mint,creator,events:[e]}).acceptedCount!==1)throw Error('CREATOR_ARCHIVE_INTEGRITY_FAILURE');
  // An obsolete producer remains a rejecting instruction variant. Omitting it
  // could let a surviving observation or newer conflicting variant be counted.
  events.push({...e,...(!currentProducer(e)?{independentlyVerified:false,archiveQuarantined:true,archiveQuarantineReason:'obsolete_producer'}:{}),evidenceProvenance:{...p,retrievedThisPass:false,restoredFrom:'immutable_runtime_archive'}});
 }
 // Keep conflicting amount/class variants for the existing ledger quarantine.
 return deduplicateCreatorEvents(canonicalizeCurrentCreatorTradeProofs(events));
}
/** A current supported decoder may supersede an obsolete producer only after
 * a finalized receipt was actually retrieved and reverified this pass. A
 * different amount/class/slot/account stays a rejecting instruction variant. */
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
const supersessionDiagnostics=new Set(['decoderVersion','independentlyVerified','instructionVerified','archiveQuarantined','archiveQuarantineReason','evidenceProvenance','sourceProvider','verificationStatus']);
function sameReverifiedProof(old,fresh){
 // A new producer may add stronger proof, but cannot silently discard an older
 // economic/account/schedule assertion that it does not reproduce exactly.
 return Object.entries(old).every(([key,value])=>value===undefined||supersessionDiagnostics.has(key)||JSON.stringify(stable(value))===JSON.stringify(stable(fresh[key])));
}
// Legacy compact observations may omit the slot and newer proof fields. They
// remain rejecting variants unless the exact fresh receipt binds the physical
// token instruction and a qualified same-identity proof reproduces every field.
function receiptBindsCurrentMovement(event,tx){
 try{
  if(tx?.meta?.err!==null||tx.transaction?.signatures?.[0]!==event.signature||tx.slot!==event.slot||tx.blockTime!==event.timestamp)return false;
  const message=tx.transaction.message,keys=message.accountKeys.map(k=>typeof k==='string'?k:k.pubkey);
  if(!message.accountKeys.some(k=>k.pubkey===event.creator&&k.signer===true))return false;
  const ix=event.innerInstructionIndex==null?message.instructions[event.instructionIndex]:tx.meta.innerInstructions.find(g=>g.index===event.instructionIndex)?.instructions[event.innerInstructionIndex];
  const info=ix?.parsed?.info,kind=ix?.parsed?.type;
  if(!['transfer','transferChecked','burn','burnChecked'].includes(kind)||ix.programId!==event.tokenProgram||!['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(ix.programId)||String(info.tokenAmount?.amount??info.amount)!==event.amountRaw||info.mint!==undefined&&info.mint!==event.mint||info.tokenAmount&&info.tokenAmount.decimals!==event.decimals)return false;
  const source=info.source??info.account,destination=info.destination;
  if(source!==event.sourceTokenAccount||destination!==event.destinationTokenAccount)return false;
  const rows=(name,address)=>tx.meta[name].filter(b=>keys[b.accountIndex]===address);
  const all=[...rows('preTokenBalances',source),...rows('postTokenBalances',source),...(destination?[...rows('preTokenBalances',destination),...rows('postTokenBalances',destination)]:[])];
  if(!all.length||all.some(b=>b.mint!==event.mint||b.programId!==event.tokenProgram||b.uiTokenAmount?.decimals!==event.decimals))return false;
  const own=name=>tx.meta[name].filter(b=>b.mint===event.mint&&b.owner===event.creator).reduce((n,b)=>n+BigInt(b.uiTokenAmount.amount),0n);
  const sign=['PURCHASE','EXTERNAL_RECEIPT','ESCROW_WITHDRAWAL'].includes(event.type)?1n:-1n;
  return own('postTokenBalances')-own('preTokenBalances')===sign*BigInt(event.amountRaw);
 }catch{return false;}
}
function compactLegacyMatchesReceipt(old,fresh,tx){
 if(old.slot!==undefined||!receiptBindsCurrentMovement(fresh,tx))return false;
 const provenance=old.evidenceProvenance;
 if(provenance!==undefined){
  if(!provenance||typeof provenance!=='object'||Array.isArray(provenance))return false;
  const bindings={mint:fresh.mint,slot:fresh.slot,transactionSignature:fresh.signature,instructionIdentifier:fresh.signature+':'+fresh.instructionIndex+':'+String(fresh.innerInstructionIndex??'outer'),amountRaw:fresh.amountRaw,evidenceType:fresh.type};
  if(Object.entries(bindings).some(([key,value])=>provenance[key]!==undefined&&provenance[key]!==value))return false;
 }

 const exact=['mint','creator','signature','instructionIndex','type','timestamp','amountRaw'];
 if(!exact.every(k=>old[k]===fresh[k])||(old.innerInstructionIndex??null)!==(fresh.innerInstructionIndex??null))return false;
 const proofs=[fresh,...(fresh.supportingQualifiedTradeProofs||[])].filter(p=>currentProducer(p)&&p.independentlyVerified===true&&p.instructionVerified===true&&[...exact,'slot','sourceTokenAccount','destinationTokenAccount','tokenProgram','decimals'].every(k=>p[k]===fresh[k])&&(p.innerInstructionIndex??null)===(fresh.innerInstructionIndex??null));
 return proofs.some(proof=>sameReverifiedProof(old,proof)&&Object.keys(old).every(key=>supersessionDiagnostics.has(key)||fresh[key]===undefined||proof[key]===undefined||JSON.stringify(stable(fresh[key]))===JSON.stringify(stable(proof[key]))));
}
export function supersedeReverifiedCreatorArchive(events,transactions,sources,{currentPassEvents=events,validatedArchiveEvents=[],supersessionDiagnostics:privateDiagnostics=[]}={}){
 const persisted=validatedArchiveEvents.filter(event=>currentProducer(event)&&event.independentlyVerified===true&&event.instructionVerified===true&&event.verificationStatus==='verified_instruction_and_balance_evidence'&&event.evidenceProvenance?.restoredFrom==='immutable_runtime_archive');
 const current=[...persisted,...currentPassEvents.filter(fresh=>fresh.independentlyVerified===true&&fresh.instructionVerified===true&&currentProducer(fresh)&&sources.has(fresh.signature)&&transactions.get(fresh.signature)?.meta?.err===null&&transactions.get(fresh.signature)?.transaction?.signatures?.[0]===fresh.signature&&fresh.evidenceProvenance?.retrievedThisPass===true)];
 return events.filter(old=>{
  if(currentProducer(old)||old.archiveQuarantined===true&&old.archiveQuarantineReason!=='obsolete_producer')return true;
  return !current.some(fresh=>{
   if(['mint','creator','signature','instructionIndex','type','timestamp','amountRaw','slot'].every(key=>fresh[key]===old[key])&&(fresh.innerInstructionIndex??null)===(old.innerInstructionIndex??null)&&sameReverifiedProof(old,fresh))return true;
   if(!sources.has(fresh.signature)||fresh.evidenceProvenance?.retrievedThisPass!==true||!compactLegacyMatchesReceipt(old,fresh,transactions.get(fresh.signature)))return false;
   if(Array.isArray(privateDiagnostics)&&privateDiagnostics.length<32){
    const hash=value=>createHash('sha256').update(JSON.stringify(stable(value))).digest('hex'),compact=Object.fromEntries(['mint','creator','signature','instructionIndex','innerInstructionIndex','slot','timestamp','type','amountRaw','sourceTokenAccount','destinationTokenAccount','tokenProgram','decimals','quoteMint','quoteAmountRaw','bothWalletsAttributed','settlementVerified','instructionVerified','decoderVersion'].filter(key=>old[key]!==undefined).map(key=>[key,old[key]]));
    privateDiagnostics.push({oldProofSha256:hash(old),freshReceiptSha256:hash(transactions.get(fresh.signature)),instructionIdentifier:fresh.signature+':'+fresh.instructionIndex+':'+String(fresh.innerInstructionIndex??'outer'),reason:'compact_legacy_assertion_replaced_after_exact_fresh_receipt_and_qualified_same_instruction_proof',source:'previous_private_observation',...(Buffer.byteLength(JSON.stringify(compact))<=2048?{oldCompactAssertion:compact}:{})});
   }
   return true;
  });
 });
}

/** Validated obsolete archive identities are discovery hints, never proof. A
 * rotating private cursor survives raw receipt eviction; unavailable/unsupported
 * receipts stay unresolved and are revisited on a later bounded cycle. */
function previousObservationHints(observation,mint,creator){
 const provenance=observation?.historicalEvidenceProvenance;
 if(observation?.mint!==mint||observation?.creator?.creator!==creator||provenance?.immutableReceiptsRevalidated!==true||provenance.source!=='admitted_finalized_rpc'||!Number.isFinite(Date.parse(observation.observedAt))||!Array.isArray(observation.creator.events)||observation.creator.events.length>1000||Buffer.byteLength(JSON.stringify(observation.creator.events))>196608)return [];
 const classes=new Set(['PURCHASE','VERIFIED_SALE','VERIFIED_BURN','EXTERNAL_TRANSFER_OUT','EXTERNAL_RECEIPT','ESCROW_DEPOSIT','ESCROW_WITHDRAWAL','DIRECT_MINT_RECEIPT','LAUNCH_DISTRIBUTION']);
 return retainCreatorObservationEvents(observation.creator.events).filter(e=>{
  if(e?.mint!==mint||e.creator!==creator||e.archiveQuarantined!==true||e.archiveQuarantineReason!=='obsolete_producer'||!signature.test(e.signature||'')||!Number.isSafeInteger(e.instructionIndex)||e.instructionIndex<0||e.instructionIndex>255||e.innerInstructionIndex!=null&&(!Number.isSafeInteger(e.innerInstructionIndex)||e.innerInstructionIndex<0||e.innerInstructionIndex>65535)||!classes.has(e.type)||typeof e.amountRaw!=='string'||!/^[1-9][0-9]*$/.test(e.amountRaw)||BigInt(e.amountRaw)>18446744073709551615n||!Number.isSafeInteger(e.timestamp)||e.timestamp<=0||e.timestamp>Math.floor(Date.parse(observation.observedAt)/1000)||e.slot!==undefined&&(!Number.isSafeInteger(e.slot)||e.slot<0))return false;
  const p=e.evidenceProvenance;if(!p)return true;
  return p.mint===mint&&p.transactionSignature===e.signature&&p.instructionIdentifier===e.signature+':'+e.instructionIndex+':'+String(e.innerInstructionIndex??'outer')&&p.amountRaw===e.amountRaw&&p.evidenceType===e.type&&p.slot===e.slot&&p.decoderVersion===e.decoderVersion&&['getTransaction','getTransactionsForAddress'].includes(p.sourceMethod)&&typeof p.sourceProvider==='string'&&!!p.sourceProvider&&typeof p.attributionBasis==='string'&&!!p.attributionBasis&&Number.isFinite(Date.parse(p.observedAt))&&Date.parse(p.observedAt)<=Date.parse(observation.observedAt)+5000;
 });
}
export function planCreatorArchiveRevalidation({mint,creator,validatedArchiveEvents=[],previous=null,previousObservation=null,limit=2,preferredSignatures=[]}={}){
 if(!Number.isInteger(limit)||limit<1||limit>2)throw Error('INVALID_ARCHIVE_REVALIDATION_LIMIT');
 const unresolved=supersedeReverifiedCreatorArchive(validatedArchiveEvents,new Map(),new Map(),{currentPassEvents:[],validatedArchiveEvents});
 const preferred=new Set(preferredSignatures);
 const pending=[...new Set([...unresolved,...previousObservationHints(previousObservation,mint,creator)].filter(event=>event.mint===mint&&event.creator===creator&&event.archiveQuarantined===true&&event.archiveQuarantineReason==='obsolete_producer'&&signature.test(event.signature||'')).map(event=>event.signature))].sort((a,b)=>Number(preferred.has(b))-Number(preferred.has(a))||a.localeCompare(b));
 const cursor=previous?.version===1&&previous.mint===mint&&previous.creator===creator&&signature.test(previous.lastAttemptedSignature||'')?previous.lastAttemptedSignature:null;
 const priorIndex=cursor?pending.indexOf(cursor):-1,index=priorIndex<0?0:(priorIndex+1)%Math.max(1,pending.length);
 return {pendingSignatures:pending,selectedSignatures:[...pending.slice(index),...pending.slice(0,index)].slice(0,limit),lastAttemptedSignature:cursor};
}

/** Retained observations never grant an obsolete producer current authority.
 * Preserve every economic field, original slot and original provenance while
 * clearing only per-pass freshness and applying an explicit proof quarantine. */
export function retainCreatorObservationEvents(events=[]){
 return events.map(event=>({...event,...(!currentProducer(event)?{independentlyVerified:false,archiveQuarantined:true,archiveQuarantineReason:event.archiveQuarantineReason||'obsolete_producer'}:{}),...(event.evidenceProvenance?.retrievedThisPass===true?{evidenceProvenance:{...event.evidenceProvenance,retrievedThisPass:false}}:{})}));
}

/** Select a full current routed proof only when both qualified producers agree
 * on the same physical acquisition. Producer-specific labels remain in the
 * supporting proof; numeric/account/control disagreements quarantine the group. */
export function canonicalizeCurrentCreatorTradeProofs(events=[]){
 const launchVersion='pump-create-v2-exact-sol-transaction-local-v1',routedVersions=['pump-trade-cpi-boundary-v7','pump-trade-cpi-boundary-v8','pump-trade-cpi-boundary-v9','pump-trade-cpi-boundary-v10'],groups=new Map();
 const groupId=event=>event.signature+':'+event.instructionIndex+':'+String(event.innerInstructionIndex??'outer');
 for(const event of events)if([launchVersion,...routedVersions].includes(event.decoderVersion)&&event.type==='PURCHASE'&&event.independentlyVerified===true&&event.instructionVerified===true){const id=groupId(event),group=groups.get(id)||[];group.push(event);groups.set(id,group);}
 const replacements=new Map();
 const labels=new Set([...supersessionDiagnostics,'protocolInstruction','quoteSettlement','supportingQualifiedTradeProofs']);
 const exact=['mint','creator','signature','instructionIndex','innerInstructionIndex','slot','timestamp','type','amountRaw','sourceTokenAccount','destinationTokenAccount','tokenProgram','decimals','quoteMint','quoteAmountRaw'];
 for(const[id,group]of groups){
  const launches=group.filter(event=>event.decoderVersion===launchVersion&&currentProducer(event)),routed=group.filter(event=>routedVersions.includes(event.decoderVersion)&&currentProducer(event)&&event.tokenProgram!==undefined&&event.decimals!==undefined);
  if(!launches.length||!routed.length)continue;
  const selected=routed.find(event=>event.evidenceProvenance?.retrievedThisPass===true)||routed[0],launch=launches[0];
  const agree=exact.every(key=>(launch[key]??null)===(selected[key]??null))&&group.every(a=>group.every(b=>Object.keys(a).every(key=>labels.has(key)||a[key]===undefined||b[key]===undefined||JSON.stringify(stable(a[key]))===JSON.stringify(stable(b[key])))));
  if(!agree){replacements.set(id,group.map(event=>({...event,independentlyVerified:false,archiveQuarantined:true,archiveQuarantineReason:'conflicting_current_trade_proofs'})));continue;}
  const supporting=new Map();
  for(const event of group){for(const proof of [event,...(event.supportingQualifiedTradeProofs||[])]){const {supportingQualifiedTradeProofs,...flat}=proof,semantic=Object.fromEntries(Object.entries(flat).filter(([key])=>!supersessionDiagnostics.has(key)));const key=JSON.stringify(stable(semantic));if(!supporting.has(key))supporting.set(key,flat);}}
  if(supporting.size>32)throw Error('CURRENT_TRADE_PROOF_VARIANT_BOUND');
  replacements.set(id,[{...selected,supportingQualifiedTradeProofs:[...supporting.values()]}]);
 }
 const emitted=new Set(),out=[];
 for(const event of events){const id=groupId(event),replacement=replacements.get(id),eligible=[launchVersion,...routedVersions].includes(event.decoderVersion)&&event.type==='PURCHASE'&&event.independentlyVerified===true&&event.instructionVerified===true;if(!replacement||!eligible){out.push(event);continue;}if(!emitted.has(id)){out.push(...replacement);emitted.add(id);}}
 return out;
}
