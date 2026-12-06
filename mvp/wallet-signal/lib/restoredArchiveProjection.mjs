import {summarizeCreatorAcquisitionLedger} from './creatorAcquisitionLedger.mjs';
import {reconcileCreatorHistoryWindow} from './creatorHistoryAccountingV1.mjs';
import {projectTokenIssuanceEvidence} from './tokenIssuanceFacts.mjs';
import {projectJupiterLockHistoricalAllocations} from './jupiterLockCreatorMovement.mjs';

export const INVESTIGATION_OBSERVATION_BYTES=262144;
// PostgreSQL checks jsonb::text, which adds a space after every separator and
// expands exponent notation. Compact transport JSON is not the CAS byte size.
function numericText(value){
 const text=JSON.stringify(value),match=/^(-?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(text);if(!match)return text;
 const digits=match[2]+(match[3]||''),point=match[2].length+Number(match[4]);
 return match[1]+(point<=0?'0.'+'0'.repeat(-point)+digits:point>=digits.length?digits+'0'.repeat(point-digits.length):digits.slice(0,point)+'.'+digits.slice(point));
}
export function postgresJsonbTextBytes(value){
 // Stringify once to preserve the sent body's undefined/toJSON/array-hole
 // semantics. Count jsonb's added separator spaces and expanded exponents
 // without parsing and allocating a second full observation string. String
 // tokens consume their escapes and punctuation before either is inspected.
 const sent=JSON.stringify(value);if(sent===undefined)return JSON.parse(sent);
 let size=Buffer.byteLength(sent);
 for(const match of sent.matchAll(/"[^"\\]*(?:\\.[^"\\]*)*"|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|([,:])/g)){
  if(match[1])size+=numericText(Number(match[1])).length-match[1].length;
  else if(match[2])size++;
 }
 return size;
}
const bytes=postgresJsonbTextBytes;
const identity=e=>e.signature+':'+e.instructionIndex+':'+String(e.innerInstructionIndex??'outer');
// Deduplication may retain an older observation object instead of the matching
// validated archive object. Eligibility therefore binds proof semantics, not the
// winning object's diagnostic provenance marker alone.
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
export function creatorArchiveSemanticKey(event){
 const proof=JSON.parse(JSON.stringify(event));
 if(proof.evidenceProvenance){delete proof.evidenceProvenance.retrievedThisPass;delete proof.evidenceProvenance.restoredFrom;}
 return JSON.stringify(canonical(proof));
}
export const issuanceArchiveSemanticKey=fact=>JSON.stringify(canonical(JSON.parse(JSON.stringify(fact))));
const jupiterTargetKey=row=>JSON.stringify(canonical(Object.fromEntries(['mint','creator','escrow','tokenAccount','tokenProgram','decimals','creationProofs','withdrawalProofs'].map(k=>[k,row?.[k]??null]))));
const dynamicJupiter=row=>row?.currentObservation?.currentAccountStateVerified===true||row?.upgradeControl?.programUpgradeAuthorityVerified===true;
const ledgerFields=['directMintReceivedRaw','launchRaw','externalReceivedRaw','rewardReceivedRaw','ordinaryIncomingRaw','escrowDepositedRaw','protocolEscrowDepositedRaw','escrowWithdrawnRaw','protocolFeesPaidRaw','ordinaryOutgoingRaw','totalAcquiredRaw'];
function refreshCreatorView(observation){
 const {mint,creator:record}=observation,creator=record?.creator;if(!creator)return;
 const events=record.events||[],ledger=summarizeCreatorAcquisitionLedger({mint,creator,events,historyComplete:false,attributionComplete:false});
 if(record.behaviourV2){record.behaviourV2={...record.behaviourV2,ledger,verifiedEventsRecovered:ledger.acceptedCount,historyStatus:ledger.acceptedCount?'incomplete_history_with_recovered_events':'no_matching_events_in_incomplete_history',historyComplete:false,...Object.fromEntries(ledgerFields.map(k=>[k,ledger[k]]))};}
 const wallet=observation.adaptiveCreator?.currentWallet;
 observation.creatorAccounting=reconcileCreatorHistoryWindow({mint,creator,events,closingBalanceRaw:wallet?.rawBalance,closingVerified:!!wallet});
 const observedTargets=observation.jupiterLockAllocations||[];
 observation.jupiterLockAllocations=projectJupiterLockHistoricalAllocations({mint,creator,events}).map(row=>{
  const current=observedTargets.find(old=>dynamicJupiter(old)&&jupiterTargetKey(old)===jupiterTargetKey(row));if(!current)return row;
  return {...row,...Object.fromEntries(['currentObservation','currentBalanceRaw','currentStateVerified','remainingBalanceVerified','upgradeControl','programUpgradeAuthorityVerified','limitations'].filter(k=>Object.hasOwn(current,k)).map(k=>[k,current[k]]))};
 });
}
/** All archive variants have already been validated and merged before this view
 * projection. Keep every rejected instruction group, so a size limit cannot hide
 * a contradiction. Fresh receipt-backed events/facts are never removed. Only
 * immutable archived facts may leave the bounded report; their archive is intact.
 */
export function boundRestoredArchiveObservation(observation,{protectedSignatures=new Set(),archivedIssuanceFactKeys=new Set(),archivedCreatorEventKeys=new Set()}={}){
 const originalBytes=bytes(observation);if(originalBytes<=INVESTIGATION_OBSERVATION_BYTES)return observation;
 const out={...observation,creator:observation.creator?{...observation.creator,events:[...(observation.creator.events||[])]}:observation.creator};
 const creator=out.creator?.creator,events=out.creator?.events||[],ledger=creator?summarizeCreatorAcquisitionLedger({mint:out.mint,creator,events,historyComplete:false,attributionComplete:false}):null;
 const rejected=new Set((ledger?.rejected||[]).map(r=>r.id)),groups=new Map(),choices=[];
 // Current controls were freshly verified during this pass. Their historical
 // binding proofs must remain in the view; otherwise projection could erase
 // fresh evidence or attach it to a different escrow/account/schedule.
 const currentJupiterProofs=new Set((out.jupiterLockAllocations||[]).filter(dynamicJupiter).flatMap(row=>[...(row.creationProofs||[]),...(row.withdrawalProofs||[])].map(identity)));
 for(const event of events){const id=identity(event),group=groups.get(id)||[];group.push(event);groups.set(id,group);}
 for(const [id,group]of groups)if(!rejected.has(id)&&!currentJupiterProofs.has(id)&&group.every(e=>archivedCreatorEventKeys.has(creatorArchiveSemanticKey(e))&&!protectedSignatures.has(e.signature)))choices.push({type:'creator',id,size:bytes(group)});
 const issuanceGroups=new Map();for(const fact of out.tokenIssuanceEvidence?.facts||[]){const group=issuanceGroups.get(fact.signature)||[];group.push(fact);issuanceGroups.set(fact.signature,group);}
 for(const [signature,group]of issuanceGroups)if(group.every(fact=>archivedIssuanceFactKeys.has(issuanceArchiveSemanticKey(fact)))&&!protectedSignatures.has(signature))choices.push({type:'issuance',id:signature,size:bytes(group)});
 choices.sort((a,b)=>b.size-a.size||a.type.localeCompare(b.type)||a.id.localeCompare(b.id));
 let omittedCreatorEvents=0,omittedIssuanceFacts=0,omittedIssuanceTransactions=0;
 for(const choice of choices){
  if(choice.type==='creator'){const before=out.creator.events.length;out.creator.events=out.creator.events.filter(e=>identity(e)!==choice.id);omittedCreatorEvents+=before-out.creator.events.length;}
  else{const facts=out.tokenIssuanceEvidence.facts.filter(e=>e.signature!==choice.id);omittedIssuanceFacts+=out.tokenIssuanceEvidence.facts.length-facts.length;omittedIssuanceTransactions++;out.tokenIssuanceEvidence=projectTokenIssuanceEvidence({...out.tokenIssuanceEvidence,facts},out.mint);if(!out.tokenIssuanceEvidence)throw Error('ARCHIVE_VIEW_ISSUANCE_INTEGRITY_FAILURE');}
  refreshCreatorView(out);
  out.archiveViewRetention={status:'bounded_archived_evidence_view',originalBytes,byteLimit:INVESTIGATION_OBSERVATION_BYTES,byteMeasurement:'postgresql_jsonb_text',omittedCreatorEvents,omittedIssuanceFacts,omittedIssuanceTransactions,immutableArchiveUnchanged:true,freshEvidenceOmitted:false,historyComplete:false,limitation:'Some already archived historical facts are omitted from this bounded report after complete conflict checking. The report is not complete history.'};
  if(omittedCreatorEvents&&out.creatorArchiveRestoration)out.creatorArchiveRestoration={...out.creatorArchiveRestoration,status:'runtime_archive_partially_restored',viewOmittedEvents:omittedCreatorEvents};
  if(omittedIssuanceFacts&&out.issuanceArchiveRestoration)out.issuanceArchiveRestoration={...out.issuanceArchiveRestoration,status:'runtime_archive_partially_restored',viewOmittedFacts:omittedIssuanceFacts};
  if(bytes(out)<=INVESTIGATION_OBSERVATION_BYTES)return out;
 }
 // Do not trim new evidence, rejected instruction variants or raw receipts to
 // manufacture a successful save. Existing CAS state remains intact on failure.
 throw Error('INVESTIGATION_OBSERVATION_BOUND_EXCEEDED');
}
