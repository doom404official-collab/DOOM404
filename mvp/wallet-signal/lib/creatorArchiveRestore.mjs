import {summarizeCreatorAcquisitionLedger} from './creatorAcquisitionLedger.mjs';
import {deduplicateCreatorEvents} from './creatorHistoryAccountingV1.mjs';
import {PublicKey} from '@solana/web3.js';

const address=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const signature=/^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
function validArchivedNativeCashback(event){
 if(event.nativeCashbackEvidence===undefined)return true;
 try{const proof=event.nativeCashbackEvidence;
  return event.type==='VERIFIED_SALE'&&event.protocol==='pump_fun'&&event.quoteMint==='So11111111111111111111111111111111111111112'&&['complete_cashback_82dacacf','buyback_prefix'].includes(event.nativeTradeEventLayout)&&typeof proof?.amountRaw==='string'&&/^[1-9][0-9]*$/.test(proof.amountRaw)&&BigInt(proof.amountRaw)<=18446744073709551615n&&proof.verification==='canonical_user_volume_accumulator_and_exact_lamport_residual'&&proof.economicOwnershipEstablished===false&&proof.withdrawalAvailabilityEstablished===false&&proof.recipient===PublicKey.findProgramAddressSync([Buffer.from('user_volume_accumulator'),new PublicKey(event.creator).toBuffer()],new PublicKey('6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P'))[0].toBase58();
 }catch{return false;}
}
// Only current producer contracts may be restored without their raw receipt.
// The generic historical pipeline tag is not a sufficient proof version.
const currentProducer=e=>({
 'meteora-dbc-direct-exact-in-quote-fee-v1':()=>['PURCHASE','VERIFIED_SALE'].includes(e.type)&&e.settlementVerified===true&&e.protocol==='meteora_dbc'&&e.protocolInstruction==='swap',
 'jupiter-lock-v2-escrow-boundary-v1':()=>['ESCROW_DEPOSIT','ESCROW_WITHDRAWAL'].includes(e.type)&&e.escrowInstructionVerified===true&&e.protocol==='JupiterLock',
 'material-transfer-target-v1':()=>e.type==='EXTERNAL_TRANSFER_OUT'&&e.materialTargetProofVerified===true,
 'signed-token-transfer-boundary-v3':()=>['EXTERNAL_RECEIPT','EXTERNAL_TRANSFER_OUT'].includes(e.type)&&e.signatureVerified===true,
 'signed-token-transfer-boundary-v2':()=>['EXTERNAL_RECEIPT','EXTERNAL_TRANSFER_OUT'].includes(e.type)&&e.signatureVerified===true,
 'signed-token-burn-boundary-v3':()=>e.type==='VERIFIED_BURN'&&e.signatureVerified===true,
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
 return deduplicateCreatorEvents(events);
}
/** A current supported decoder may supersede an obsolete producer only after
 * a finalized receipt was actually retrieved and reverified this pass. A
 * different amount/class/slot/account stays a rejecting instruction variant. */
export function supersedeReverifiedCreatorArchive(events,transactions,sources){
 return events.filter(old=>{
  if(old.archiveQuarantineReason!=='obsolete_producer')return true;
  return !events.some(fresh=>fresh.independentlyVerified===true&&fresh.instructionVerified===true&&currentProducer(fresh)&&sources.has(fresh.signature)&&transactions.get(fresh.signature)?.meta?.err===null&&transactions.get(fresh.signature)?.transaction?.signatures?.[0]===fresh.signature&&fresh.evidenceProvenance?.retrievedThisPass===true&&['mint','creator','signature','instructionIndex','type','timestamp','amountRaw','slot'].every(k=>fresh[k]===old[k])&&(fresh.innerInstructionIndex??null)===(old.innerInstructionIndex??null)&&['sourceTokenAccount','destinationTokenAccount'].every(k=>old[k]===undefined||fresh[k]===old[k]));
 });
}
