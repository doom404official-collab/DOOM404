import {materialTransferRecipient,retainedMaterialRecipients} from './materialTransferRecipient.mjs';
import {summarizeCreatorAcquisitionLedger} from './creatorAcquisitionLedger.mjs';
const decoder='material-transfer-target-v1';
const identity=e=>e.signature+':'+e.instructionIndex+':'+String(e.innerInstructionIndex??'outer');
const fields=['mint','creator','signature','instructionIndex','innerInstructionIndex','slot','amountRaw','sourceTokenAccount','destinationTokenAccount','recipientAuthorityAtTransfer','decimals','tokenProgram'];
function valid(f,{mint,creator,now}){
 const e=f?.sourceEvent,p=e?.evidenceProvenance;
 if(f?.evidenceType!=='material_transfer_target'||f.decoderVersion!==decoder||f.verificationStatus!=='verified_material_transfer_target'||f.mint!==mint||f.creator!==creator||!Number.isSafeInteger(f.timestamp)||f.timestamp<=0||f.timestamp>Math.floor(now/1000)||!Number.isFinite(Date.parse(f.observedAt))||Date.parse(f.observedAt)>now+5000||e?.decoderVersion!==decoder||e.materialTargetProofVerified!==true||e.type!=='EXTERNAL_TRANSFER_OUT'||e.timestamp!==f.timestamp||e.mint!==mint||e.creator!==creator||e.signature!==f.signature||e.instructionIndex!==f.instructionIndex||(e.innerInstructionIndex??null)!==(f.innerInstructionIndex??null)||e.slot!==f.slot||e.amountRaw!==f.amountRaw||e.sourceTokenAccount!==f.sourceTokenAccount||e.destinationTokenAccount!==f.destinationTokenAccount||p?.decoderVersion!==decoder||p?.mint!==mint||p?.transactionSignature!==f.signature||p?.instructionIdentifier!==identity(f)||p?.amountRaw!==f.amountRaw||p?.slot!==f.slot||p?.sourceProvider!==f.sourceProvider||p?.sourceMethod!==f.sourceMethod||Date.parse(p?.observedAt)!==Date.parse(f.observedAt)||summarizeCreatorAcquisitionLedger({mint,creator,events:[e]}).acceptedCount!==1)return false;
 return retainedMaterialRecipients({mint,creator,events:[e],supplyRaw:f.supplyRawAtObservation,previousObservation:{mint,creator:{creator},materialTransferInvestigations:[f]}}).length===1;
}
/** Only a transaction freshly available to the normal verified decoder may
 * introduce a target fact. An old incomplete target is never fabricated. */
export function createMaterialTargetFacts({mint,creator,events=[],transactions,supplyRaw,now=Date.now()}={}){
 const out=[];
 for(const event of events){
  const tx=transactions.get(event.signature),target=materialTransferRecipient({mint,creator,event,transaction:tx,supplyRaw}),p=event.evidenceProvenance;
  if(!target||!p||p.transactionSignature!==event.signature||p.mint!==mint||p.amountRaw!==event.amountRaw||p.slot!==tx.slot)continue;
  const sourceEvent={...event,sourceTokenAccount:target.sourceTokenAccount,destinationTokenAccount:target.destinationTokenAccount,decoderVersion:decoder,materialTargetProofVerified:true,evidenceProvenance:{...p,decoderVersion:decoder,supportingEventDecoderVersion:event.decoderVersion}};
  const fact={...target,timestamp:event.timestamp,evidenceType:'material_transfer_target',decoderVersion:decoder,verificationStatus:'verified_material_transfer_target',supplyRawAtObservation:supplyRaw,sourceProvider:p.sourceProvider,sourceMethod:p.sourceMethod,observedAt:p.observedAt,sourceEvent,historyComplete:false};
  if(valid(fact,{mint,creator,now}))out.push(fact);
 }
 return out;
}
export function restoreMaterialTargetRows(rows,{mint,creator,now=Date.now()}={}){
 if(!Array.isArray(rows)||rows.length>64||Buffer.byteLength(JSON.stringify(rows))>196608)throw Error('MATERIAL_TARGET_ARCHIVE_BOUND_EXCEEDED');
 const facts=new Map(),conflicts=new Set();
 for(const r of rows){const f=r?.evidence;
  if(r?.namespace!=='runtime'||r.candidate_sha!==''||r.evidence_type!=='material_transfer_target'||r.mint!==mint||r.signature!==f?.signature||r.instruction_id!==identity(f)||r.decoder_version!==decoder||r.subject_token_account!==f.destinationTokenAccount||r.origin_signature!==f.signature||String(r.amount_raw)!==f.amountRaw||String(r.slot)!==String(f.slot)||String(r.block_timestamp)!==String(f.timestamp)||r.token_program!==f.tokenProgram||r.source_provider!==f.sourceProvider||r.source_method!==f.sourceMethod||Date.parse(r.observed_at)!==Date.parse(f.observedAt)||r.attribution_basis!=='verified_original_material_transfer_target_no_ownership_inference'||!/^verified_material_transfer_target:[a-f0-9]{32}$/.test(r.verification_status)||!valid(f,{mint,creator,now}))throw Error('MATERIAL_TARGET_ARCHIVE_INTEGRITY_FAILURE');
  const id=identity(f),old=facts.get(id);if(old&&fields.some(k=>(old[k]??null)!==(f[k]??null))){conflicts.add(id);facts.delete(id);}else if(!conflicts.has(id))facts.set(id,f);
 }
 return {facts:[...facts.values()],conflictingInstructionIds:[...conflicts]};
}
/** Current material proof can supersede only an exact obsolete archive tag;
 * a different amount/class/account assertion still reaches ledger quarantine. */
export function mergeMaterialArchiveEvents(events,facts,{retainedFacts=new Set()}={}){
 const restored=facts.map(f=>({...f.sourceEvent,evidenceProvenance:{...f.sourceEvent.evidenceProvenance,retrievedThisPass:false,restoredFrom:retainedFacts.has(f)?'retained_validated_material_target':'immutable_material_target_archive'}}));
 return [...events.filter(e=>e.archiveQuarantineReason!=='obsolete_producer'||!restored.some(r=>identity(r)===identity(e)&&['mint','creator','type','timestamp','amountRaw','slot'].every(k=>r[k]===e[k])&&['sourceTokenAccount','destinationTokenAccount'].every(k=>e[k]===undefined||r[k]===e[k]))),...restored];
}

/** Revalidate stored complete target facts; snapshot markers or current balances
 * alone never authorize historical materiality. Preserve conflict quarantine. */
export function combineMaterialTargetFacts({archived={facts:[],conflictingInstructionIds:[]},previousFacts=[],mint,creator,now=Date.now()}={}){
 if(!Array.isArray(previousFacts)||previousFacts.length>16||previousFacts.some(fact=>!valid(fact,{mint,creator,now})))throw Error('RETAINED_MATERIAL_TARGET_INTEGRITY_FAILURE');
 const facts=new Map(),conflicts=new Set(archived.conflictingInstructionIds),retainedFacts=new Set(previousFacts);
 for(const fact of [...archived.facts,...previousFacts]){const id=identity(fact),prior=facts.get(id);if(prior&&fields.some(key=>(prior[key]??null)!==(fact[key]??null))){conflicts.add(id);facts.delete(id);}else if(!conflicts.has(id)&&!prior)facts.set(id,fact);}
 return {facts:[...facts.values()],conflictingInstructionIds:[...conflicts],retainedFacts};
}
