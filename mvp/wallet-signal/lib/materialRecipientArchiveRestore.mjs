import {PublicKey} from '@solana/web3.js';
const decoder='material-recipient-account-boundary-v1',programs=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const address=x=>{try{return typeof x==='string'&&new PublicKey(x).toBase58()===x;}catch{return false;}};
const uint=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
const signature=x=>typeof x==='string'&&/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(x);
const id=e=>e.signature+':'+e.instructionIndex+':'+String(e.innerInstructionIndex??'outer');
const position=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
function validTarget(target,mint){return target?.mint===mint&&address(mint)&&address(target.destinationTokenAccount)&&signature(target.signature)&&programs.has(target.tokenProgram)&&position(target.slot,Number.MAX_SAFE_INTEGER);}
function validEvent(e,target,now){return e?.mint===target.mint&&e.tokenProgram===target.tokenProgram&&signature(e.signature)&&position(e.instructionIndex,1024)&&(e.innerInstructionIndex==null||position(e.innerInstructionIndex,4096))&&position(e.slot,Number.MAX_SAFE_INTEGER)&&e.slot>=target.slot&&Number.isSafeInteger(e.timestamp)&&e.timestamp>0&&e.timestamp<=Math.floor(now/1000)&&uint(e.amountRaw)&&BigInt(e.amountRaw)>0n&&e.decoderVersion===decoder&&e.classification==='verified_recipient_account_transfer'&&e.verificationStatus==='verified_instruction_and_account_balance'&&e.evidenceType==='recipient_account_transfer'&&e.saleEstablished===false&&e.recipientCreatorControlEstablished===false&&[e.sourceTokenAccount,e.destinationTokenAccount,e.sourceAuthorityAtTransaction,e.destinationAuthorityAtTransaction].every(address)&&e.sourceTokenAccount!==e.destinationTokenAccount&&(e.direction==='outgoing'&&e.sourceTokenAccount===target.destinationTokenAccount||e.direction==='incoming'&&e.destinationTokenAccount===target.destinationTokenAccount);}
const diagnostics=new Set(['sourceProvider','sourceMethod','observedAt','restoredFrom']);
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])):value;
const semantic=e=>JSON.stringify(stable(Object.fromEntries(Object.entries(e).filter(([k])=>!diagnostics.has(k)))));
/** Check every variant before bounding the report view. No sale, ownership,
 * current balance or cursor is inferred from immutable historical movements. */
export function mergeMaterialRecipientEvents(events,{target,now=Date.now(),conflictingInstructionIds=[],preferredInstructionIds=[]}={}){
 if(!validTarget(target,target?.mint)||!Array.isArray(events)||events.length>1024||Buffer.byteLength(JSON.stringify(events))>2097152||!Array.isArray(conflictingInstructionIds)||conflictingInstructionIds.length>1024||!Array.isArray(preferredInstructionIds)||preferredInstructionIds.length>1024)throw Error('MATERIAL_RECIPIENT_ARCHIVE_BOUND_EXCEEDED');
 const byId=new Map(),conflicts=new Set(conflictingInstructionIds);
 for(const e of events){if(!validEvent(e,target,now))throw Error('MATERIAL_RECIPIENT_ARCHIVE_INTEGRITY_FAILURE');const key=id(e),prior=byId.get(key);if(prior&&semantic(prior)!==semantic(e)){conflicts.add(key);byId.delete(key);}else if(!conflicts.has(key))byId.set(key,structuredClone(e));}
 const all=[...byId.values()].sort((a,b)=>a.slot-b.slot||a.signature.localeCompare(b.signature)||a.instructionIndex-b.instructionIndex||(a.innerInstructionIndex??-1)-(b.innerInstructionIndex??-1));
 const preferred=new Set(preferredInstructionIds),protectedEvents=all.filter(e=>preferred.has(id(e)));
 if(protectedEvents.length>96)throw Error('MATERIAL_RECIPIENT_FRESH_PROOF_BOUND_EXCEEDED');
 const remaining=96-protectedEvents.length;
 const view=[...protectedEvents,...(remaining?all.filter(e=>!preferred.has(id(e))).slice(-remaining):[])];
 const selected=new Set(view.map(id)),ordered=all.filter(e=>selected.has(id(e)));
 return {validatedEvents:all,events:ordered,conflictingInstructionIds:[...conflicts],omittedEventCount:Math.max(0,all.length-96),totalVerifiedEventCount:all.length,historyComplete:false,subsequentMovementsComplete:false};
}
export function restoreMaterialRecipientArchiveRows(rows,{mint,target,now=Date.now()}={}){
 if(!validTarget(target,mint)||!Array.isArray(rows)||rows.length>512||Buffer.byteLength(JSON.stringify(rows))>1048576)throw Error('MATERIAL_RECIPIENT_ARCHIVE_BOUND_EXCEEDED');
 const events=[];
 for(const r of rows){const e=r?.evidence;const observed=Date.parse(r?.observed_at);
  if(!validEvent(e,target,now)||r.namespace!=='runtime'||r.candidate_sha!==''||r.mint!==mint||r.evidence_type!=='recipient_account_transfer'||r.signature!==e.signature||r.instruction_id!==id(e)||r.decoder_version!==decoder||String(r.amount_raw)!==e.amountRaw||String(r.slot)!==String(e.slot)||String(r.block_timestamp)!==String(e.timestamp)||r.subject_token_account!==target.destinationTokenAccount||r.origin_signature!==target.signature||r.token_program!==target.tokenProgram||r.source_provider!==e.sourceProvider||!/^[a-z][a-z0-9_]{0,63}$/.test(r.source_provider||'')||r.source_method!==e.sourceMethod||!['getTransactionsForAddress','getTransaction','retained_verified_receipt'].includes(r.source_method)||!Number.isFinite(observed)||observed>now+5000||e.observedAt!==undefined&&Date.parse(e.observedAt)!==observed||r.attribution_basis!=='verified_material_recipient_account_binding_no_ownership_inference'||r.verification_status!==e.verificationStatus)throw Error('MATERIAL_RECIPIENT_ARCHIVE_INTEGRITY_FAILURE');
  events.push({...e,observedAt:new Date(observed).toISOString(),restoredFrom:'immutable_runtime_archive'});
 }
 return mergeMaterialRecipientEvents(events,{target,now});
}
