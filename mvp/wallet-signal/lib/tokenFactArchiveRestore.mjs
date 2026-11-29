import {projectTokenIssuanceEvidence,TOKEN_ISSUANCE_DECODER_VERSION} from './tokenIssuanceFacts.mjs';

/** Restore only complete, internally consistent issuance transaction groups.
 * Private runtime rows never confer creator identity or current controls. */
export function restoreTokenIssuanceArchiveRows(rows,{mint,now=Date.now()}={}){
 if(!Array.isArray(rows)||rows.length>512||Buffer.byteLength(JSON.stringify(rows))>196608)throw Error('TOKEN_FACT_ARCHIVE_BOUND_EXCEEDED');
 const groups=new Map(),quarantined=new Set();
 for(const row of rows){
  const e=row?.evidence,id=e?.signature+':'+e?.instructionIndex+':outer';
  if(row?.namespace!=='runtime'||row.candidate_sha!==''||row.mint!==mint||e?.mint!==mint||row.evidence_type!=='token_issuance'||row.signature!==e.signature||row.instruction_id!==id||row.subject_token_account!==e.destinationTokenAccount||row.origin_signature!==null||row.decoder_version!==e.decoderVersion||String(row.amount_raw)!==e.amountRaw||String(row.slot)!==String(e.slot)||String(row.block_timestamp)!==String(e.timestamp)||row.token_program!==e.tokenProgram||row.source_provider!==e.sourceProvider||row.source_method!==e.sourceMethod||row.verification_status!==e.verificationStatus||row.attribution_basis!=='direct_token_issuance_instruction_no_creator_inference'||!Number.isFinite(Date.parse(e.observedAt))||Date.parse(e.observedAt)>now+5000||Date.parse(row.observed_at)!==Date.parse(e.observedAt)||e.timestamp>Math.floor(now/1000))throw Error('TOKEN_FACT_ARCHIVE_INTEGRITY_FAILURE');
  if(e.decoderVersion!==TOKEN_ISSUANCE_DECODER_VERSION){quarantined.add(e.signature);continue;}
  const key=e.signature+':'+e.verificationStatus,group=groups.get(key)||new Map(),prior=group.get(id);
  if(prior&&JSON.stringify(prior)!==JSON.stringify(e)){quarantined.add(e.signature);continue;}
  group.set(id,e);groups.set(key,group);
 }
 const restored=[];
 for(const group of groups.values()){
  const facts=[...group.values()],signature=facts[0].signature;
  const normalized=projectTokenIssuanceEvidence({schemaVersion:1,mint,facts},mint);
  if(!normalized){quarantined.add(signature);continue;}
  restored.push(normalized.facts);
 }
 return {groups:restored.filter(g=>!quarantined.has(g[0].signature)),quarantinedSignatures:[...quarantined]};
}
