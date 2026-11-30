import {genericMintOriginEvidence} from './genericMintOriginFacts.mjs';
import {restoreMaterialRecipientArchiveRows} from './materialRecipientArchiveRestore.mjs';
import {produceCreatorOriginRoleFact} from './creatorOriginRoleProducer.server.mjs';
import {randomUUID} from 'node:crypto';
import {restoreCreatorArchiveRows} from './creatorArchiveRestore.mjs';
import {restoreTokenIssuanceArchiveRows} from './tokenFactArchiveRestore.mjs';
import {scannerContext} from './scannerRequestContext.mjs';
import {restoreMaterialTargetRows} from './materialTargetArchive.mjs';
/** Server-only CAS lease; caches bounded observations without modifying historical checkpoints. */
export function createTokenInvestigationStore({env=process.env,fetchImpl=fetch,now=Date.now}={}){
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(env.SUPABASE_URL||'')||!env.SUPABASE_SERVICE_ROLE_KEY)throw Error('INVESTIGATION_STORE_UNAVAILABLE');
 const root=env.SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/';
 async function call(path,body,method,{signal:callerSignal,maxBytes=null}={}){
  const admission=scannerContext.getStore();if(admission?.closed)throw Error('INVESTIGATION_ADMISSION_CLOSED');
  const signal=AbortSignal.any([callerSignal,admission?.controller?.signal,AbortSignal.timeout(4000)].filter(Boolean));signal.throwIfAborted();
  const r=await fetchImpl(root+path,{method:method||(body===undefined?'GET':'POST'),headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY,'content-type':'application/json'},cache:'no-store',signal,...(body===undefined?{}:{body:JSON.stringify(body)})});
  signal.throwIfAborted();if(!r.ok)throw Error('INVESTIGATION_STORE_UNAVAILABLE');if(r.status===204)return null;
  if(maxBytes===null)return r.json();
  const reader=r.body.getReader(),chunks=[];let size=0;const abort=()=>{reader.cancel().catch(()=>{});};signal.addEventListener('abort',abort,{once:true});
  try{signal.throwIfAborted();while(true){const value=await reader.read();signal.throwIfAborted();if(value.done)break;size+=value.value.byteLength;if(size>maxBytes){await reader.cancel();throw Error('CREATOR_ARCHIVE_BOUND_EXCEEDED');}chunks.push(value.value);}return JSON.parse(Buffer.concat(chunks).toString());}
  finally{signal.removeEventListener('abort',abort);reader.releaseLock();}
 }
 return {
  async read(mint){const rows=await call('scanner_token_investigations?mint=eq.'+mint+'&select=mint,status,observation,updated_at,lease_until,expires_at&limit=1');if(!Array.isArray(rows)||rows.length>1)throw Error('INVALID_INVESTIGATION_ROW');return rows[0]||null;},
  async readCreatorEvents(mint,creator,{signal}={}){
   if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint||'')||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(creator||''))throw Error('INVALID_ARCHIVE_IDENTITY');
   const rows=await call('scanner_creator_evidence?namespace=eq.runtime&mint=eq.'+encodeURIComponent(mint)+'&creator=eq.'+encodeURIComponent(creator)+'&select=namespace,mint,creator,signature,instruction_id,evidence_type,decoder_version,amount_raw::text,slot::text,source_provider,observed_at,attribution_basis,verification_status,evidence&order=signature,instruction_id,evidence_type,decoder_version,amount_raw&limit=513',undefined,undefined,{signal,maxBytes:196608});
   return restoreCreatorArchiveRows(rows,{mint,creator,now:now()});
  },
  async readIssuanceFacts(mint,{signal}={}){
   if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint||''))throw Error('INVALID_ARCHIVE_IDENTITY');
   const rows=await call('scanner_token_fact_evidence?namespace=eq.runtime&candidate_sha=eq.&mint=eq.'+encodeURIComponent(mint)+'&evidence_type=eq.token_issuance&select=namespace,candidate_sha,mint,signature,instruction_id,evidence_type,decoder_version,amount_raw::text,slot::text,block_timestamp::text,subject_token_account,origin_signature,token_program,source_provider,source_method,observed_at,attribution_basis,verification_status,evidence&order=signature,instruction_id,verification_status,amount_raw&limit=513',undefined,undefined,{signal,maxBytes:196608});
   return restoreTokenIssuanceArchiveRows(rows,{mint,now:now()});
  },
  async readMaterialTargets(mint,creator,{signal}={}){
   if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint||'')||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(creator||''))throw Error('INVALID_ARCHIVE_IDENTITY');
   const rows=await call('scanner_token_fact_evidence?namespace=eq.runtime&candidate_sha=eq.&mint=eq.'+encodeURIComponent(mint)+'&evidence_type=eq.material_transfer_target&evidence->>creator=eq.'+encodeURIComponent(creator)+'&select=namespace,candidate_sha,mint,signature,instruction_id,evidence_type,decoder_version,amount_raw::text,slot::text,block_timestamp::text,subject_token_account,origin_signature,token_program,source_provider,source_method,observed_at,attribution_basis,verification_status,evidence&order=signature,instruction_id,verification_status&limit=65',undefined,undefined,{signal,maxBytes:196608});
   return restoreMaterialTargetRows(rows,{mint,creator,now:now()});
  },
  async readMaterialRecipientEvents(mint,target,{signal}={}){
   if(target?.mint!==mint||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint||'')||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(target.destinationTokenAccount||'')||!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(target.signature||'')||!['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(target.tokenProgram))throw Error('INVALID_ARCHIVE_IDENTITY');
   const rows=await call('scanner_token_fact_evidence?namespace=eq.runtime&candidate_sha=eq.&mint=eq.'+encodeURIComponent(mint)+'&evidence_type=eq.recipient_account_transfer&subject_token_account=eq.'+encodeURIComponent(target.destinationTokenAccount)+'&origin_signature=eq.'+encodeURIComponent(target.signature)+'&token_program=eq.'+encodeURIComponent(target.tokenProgram)+'&select=namespace,candidate_sha,mint,signature,instruction_id,evidence_type,decoder_version,amount_raw::text,slot::text,block_timestamp::text,subject_token_account,origin_signature,token_program,source_provider,source_method,observed_at,attribution_basis,verification_status,evidence&order=signature,instruction_id,verification_status,amount_raw&limit=513',undefined,undefined,{signal,maxBytes:1048576});
   return restoreMaterialRecipientArchiveRows(rows,{mint,target,now:now()});
  },
  async expirePriorRevision(mint,previous,revision=30){
   // Invalidate only the exact completed snapshot: old algorithms or stale
   // dynamic material controls. Immutable receipts/events and CAS leases survive.
   if(previous?.mint!==mint||previous.status!=='complete'||!Number.isFinite(Date.parse(previous.updated_at))||!Number.isInteger(revision)||![7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30].includes(revision))return false;
   const observation=previous.observation,observedRevision=observation?.investigationRevision;
   if(Number.isInteger(observedRevision)&&observedRevision>revision)return false;
   const dynamicTimes=[...(observation?.jupiterLockAllocations||[]).map(r=>r.currentObservation?.observedAt||observation.observedAt),...(observation?.materialTransferInvestigations||[]).map(r=>r.currentObservation?.observedAt||observation.observedAt),...(observation?.materialAllocationEvidence?.allocations||[]).map(r=>r.observedAt||observation.materialAllocationEvidence.observedAt||observation.observedAt)];
   const staleMaterial=dynamicTimes.some(at=>!Number.isFinite(Date.parse(at))||now()-Date.parse(at)>=60000||Date.parse(at)>now()+5000);
   const archiveAt=Date.parse(observation?.observedAt),staleArchive=Number.isSafeInteger(observation?.creatorArchiveRevalidation?.pendingTransactions)&&observation.creatorArchiveRevalidation.pendingTransactions>0&&(!Number.isFinite(archiveAt)||now()-archiveAt>=15000||archiveAt>now()+5000);
   const originAt=Date.parse(observation?.observedAt),staleOrigin=observation?.originReceiptRefresh?.pending===true&&(!Number.isFinite(originAt)||now()-originAt>=60000||originAt>now()+5000);
   if(observedRevision===revision&&!staleMaterial&&!staleArchive&&!staleOrigin)return false;
   await call('scanner_token_investigations?mint=eq.'+encodeURIComponent(mint)+'&status=eq.complete&updated_at=eq.'+encodeURIComponent(previous.updated_at),{expires_at:new Date(0).toISOString()},'PATCH');return true;
  },
  async claim(mint){const owner=randomUUID();const r=await call('rpc/scanner_claim_investigation_v1',{p_mint:mint,p_owner:owner});return {...r,owner};},
  async finish(mint,owner,observation){const r=await call('rpc/scanner_finish_investigation_v1',{p_mint:mint,p_owner:owner,p_observation:observation});if(r!==true)throw Error('INVESTIGATION_SAVE_UNCONFIRMED');}
 };
}
export function publicTokenObservation(observation,now=Date.now()){if(!observation||typeof observation!=='object')return observation;const fact=produceCreatorOriginRoleFact(observation,{now});const {creatorOriginRoleFact:retainedRoleFact,transactionCache,originDiscoveryCheckpoint,creatorHistoryCheckpoint,creatorArchiveRevalidationCheckpoint,creatorHistoryRetrievalPages,jupiterLockControlInputs,...visible}=observation;if(fact)visible.creatorOriginRoleFact=fact;visible.tokenOriginEvidence=genericMintOriginEvidence(observation.mint,transactionCache||[]);if(visible.adaptiveCreator){const {checkpoint,...publicHistory}=visible.adaptiveCreator;visible.adaptiveCreator=publicHistory;}if(Array.isArray(visible.materialTransferInvestigations))visible.materialTransferInvestigations=visible.materialTransferInvestigations.map(r=>{if(!r.recipientHistory)return r;const {checkpoint,diagnostics,...history}=r.recipientHistory;return {...r,recipientHistory:history};});return visible;}
export function publicInvestigation(row,now=Date.now()){
 if(!row)return {status:'evidence_unavailable',reason:'bounded_investigation_not_started'};
 if(row.status==='running')return Date.parse(row.lease_until)>now?{status:'assessment_in_progress'}:{status:'evidence_unavailable',reason:'bounded_execution_interrupted'};
 if(Date.parse(row.expires_at)<=now)return {status:'evidence_unavailable',reason:'cached_observation_expired'};
 return publicTokenObservation(row.observation,now);
}
