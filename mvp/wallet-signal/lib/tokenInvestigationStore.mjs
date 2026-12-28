import {continuationDecision} from './progressiveContinuation.mjs';
import {postgresJsonbTextBytes,INVESTIGATION_OBSERVATION_BYTES} from './restoredArchiveProjection.mjs';
import {buildGenericMintArchive,reverifyGenericMintArchive,mergeGenericMintArchiveEvidence,privateMintArchiveReceipts} from './genericMintArchive.mjs';
import {genericMintOriginEvidence,projectMintCreation} from './genericMintOriginFacts.mjs';
import {restoreMaterialRecipientArchiveRows} from './materialRecipientArchiveRestore.mjs';
import {produceCreatorOriginRoleFact} from './creatorOriginRoleProducer.server.mjs';
import {randomUUID} from 'node:crypto';
import {restoreCreatorArchiveRows} from './creatorArchiveRestore.mjs';
import {restoreTokenIssuanceArchiveRows} from './tokenFactArchiveRestore.mjs';
import {scannerContext} from './scannerRequestContext.mjs';
import {restoreMaterialTargetRows} from './materialTargetArchive.mjs';
import {CREATOR_HISTORY_DECODER_EPOCH} from './creatorTokenHistoryV1.mjs';
import {CREATOR_ACCOUNT_ASSOCIATION_EPOCH} from './historicalAccountDiscovery.mjs';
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
  async allocationHistory(mint,{signal}={}){
   const summary=await call('rpc/scanner_verified_allocation_history_v1',{p_mint:mint},undefined,{signal,maxBytes:3072});
   if(!summary||summary.mint!==mint||summary.protocol!=='streamflow'||!Number.isSafeInteger(summary.transfers)||
     summary.transfers<1||!Number.isSafeInteger(summary.destinations)||summary.destinations<1||
     summary.destinations>summary.transfers||!Number.isInteger(summary.decimals)||summary.decimals<0||summary.decimals>255||
     ![summary.raw,summary.gapRaw].every(v=>typeof v==='string'&&/^(0|[1-9][0-9]{0,23})$/.test(v))||
     !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(summary.sender||'')||
     !/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(summary.example||''))return null;
   const {protocol,transfers,destinations,raw,gapRaw,decimals,sender,example}=summary;
   return {mint,protocol,transfers,destinations,raw,gapRaw,decimals,sender,example};
  },
  async bodyOperation({attempt,lease,packet,signal}){
   return call('rpc/scanner_body_operation_v1',{p_attempt:attempt,p_lease:lease,p_packet:packet},undefined,{signal,maxBytes:2048});
  },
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
  async expirePriorRevision(mint,previous,revision=32){
   // Invalidate only the exact completed snapshot: old algorithms or stale
   // dynamic material controls. Immutable receipts/events and CAS leases survive.
   if(previous?.mint!==mint||previous.status!=='complete'||!Number.isFinite(Date.parse(previous.updated_at))||!Number.isInteger(revision)||![7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32].includes(revision))return false;
   const observation=previous.observation,observedRevision=observation?.investigationRevision;
   if(Number.isInteger(observedRevision)&&observedRevision>revision)return false;
   const dynamicTimes=[...(observation?.jupiterLockAllocations||[]).map(r=>r.currentObservation?.observedAt||observation.observedAt),...(observation?.materialTransferInvestigations||[]).map(r=>r.currentObservation?.observedAt||observation.observedAt),...(observation?.materialAllocationEvidence?.allocations||[]).map(r=>r.observedAt||observation.materialAllocationEvidence.observedAt||observation.observedAt)];
   const staleMaterial=dynamicTimes.some(at=>!Number.isFinite(Date.parse(at))||now()-Date.parse(at)>=60000||Date.parse(at)>now()+5000);
   const archiveAt=Date.parse(observation?.observedAt),staleArchive=Number.isSafeInteger(observation?.creatorArchiveRevalidation?.pendingTransactions)&&observation.creatorArchiveRevalidation.pendingTransactions>0&&(!Number.isFinite(archiveAt)||now()-archiveAt>=15000||archiveAt>now()+5000);
   const originAt=Date.parse(observation?.observedAt),staleOrigin=observation?.originReceiptRefresh?.pending===true&&(!Number.isFinite(originAt)||now()-originAt>=60000||originAt>now()+5000);
   // Opt-in engineering preview revalidation only. Expire the exact completed
   // assessment; preserve its checkpoint, receipts, attempts and provider ledger.
   // The next execution still requires the ordinary claim/admission/budgets.
   const checkpoint=observation?.creatorHistoryCheckpoint,discovery=checkpoint?.walletDiscovery;
   const engineeringAssociationRefresh=env.SCANNER_CREATOR_ASSOCIATION_REVALIDATION==='v2'&&env.VERCEL_ENV==='preview'&&env.GLITCH_SCANNER_CAPACITY_CHANNEL==='engineering'&&env.GLITCH_SCANNER_CAPACITY_MODE==='provider'&&env.VERCEL_PROJECT_ID==='prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e'&&env.VERCEL_GIT_COMMIT_REF==='integration/glitch-app-main-20261118'&&checkpoint?.version===1&&checkpoint.mint===mint&&typeof checkpoint.creator==='string'&&checkpoint.creator===observation?.creator?.creator&&(checkpoint.decoderEpoch!==CREATOR_HISTORY_DECODER_EPOCH||discovery?.mint===mint&&discovery.creator===checkpoint.creator&&discovery.associationEpoch!==CREATOR_ACCOUNT_ASSOCIATION_EPOCH);
   if(observedRevision===revision&&!staleMaterial&&!staleArchive&&!staleOrigin&&!engineeringAssociationRefresh)return false;
   await call('scanner_token_investigations?mint=eq.'+encodeURIComponent(mint)+'&status=eq.complete&updated_at=eq.'+encodeURIComponent(previous.updated_at),{expires_at:new Date(0).toISOString()},'PATCH');return true;
  },
  genericOriginArchiveEnabled:env.SCANNER_GENERIC_ORIGIN_ARCHIVE_ENABLED==='1'&&env.SCANNER_GENERIC_ORIGIN_ARCHIVE_SCHEMA_VERIFIED==='20261130162353',
  async restoreMintOriginEvidence(mint,cached,{signal,cursor=null,cacheProvenance={}}={}){
   if(env.SCANNER_GENERIC_ORIGIN_ARCHIVE_ENABLED!=='1'||env.SCANNER_GENERIC_ORIGIN_ARCHIVE_SCHEMA_VERIFIED!=='20261130162353')return {evidence:cached,status:'disabled_pending_migration_verification',checkpoint:null};
   const archiveSignal=AbortSignal.any([signal,AbortSignal.timeout(4000)].filter(Boolean));
   const rows=[];let after=cursor||{signature:'',receiptHash:''},more=false,totalBytes=0;
   for(let page=0;page<3;page++){
    const batch=await call('rpc/scanner_read_mint_origin_archive_v1',{p_mint:mint,p_after_signature:after.signature,p_after_hash:after.receiptHash},undefined,{signal:archiveSignal,maxBytes:2097152});
    totalBytes+=Buffer.byteLength(JSON.stringify(batch));if(totalBytes>2097152)throw Error('MINT_ARCHIVE_TOTAL_RESPONSE_BOUND');
    if(!Array.isArray(batch)||batch.length>4)throw Error('MINT_ARCHIVE_PAGE_BOUND');
    for(const row of batch){if(row.mint!==mint||rows.some(r=>r.signature===row.signature&&r.receipt_hash===row.receipt_hash))throw Error('MINT_ARCHIVE_PAGE_IDENTITY');rows.push(row);}
    more=batch.length===4;if(batch.length)after={signature:batch.at(-1).signature,receiptHash:batch.at(-1).receipt_hash};if(!more)break;
   }
   const durable=reverifyGenericMintArchive({mint,rows,now:now()}),evidence=mergeGenericMintArchiveEvidence(cached,durable,cacheProvenance);
   return {evidence,quarantinedSignatures:durable.quarantinedSignatures,receipts:privateMintArchiveReceipts({mint,rows,now:now()}),status:more?'bounded_archive_view':'reverified_archive_view',checkpoint:more?{cursor:after,status:'bounded_archive_continuation',historyComplete:false}:null};
  },
  async nextProgressiveCandidate({signal,mints=null}={}){
   if(env.SCANNER_PROGRESSIVE_CONTINUATION_ENABLED!=='1'||env.SCANNER_HISTORICAL_WORKER_ENABLED!=='1')return null;
   if(mints!==null){
    if(!Array.isArray(mints)||mints.length<1||mints.length>2||new Set(mints).size!==mints.length||mints.some(m=>!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(m)))throw Error('INVALID_QUALIFICATION_COHORT');
    const rows=await call('scanner_token_investigations?mint=in.('+mints.join(',')+')&select=mint,status,observation,updated_at,expires_at,lease_until&order=updated_at,mint&limit=2',undefined,undefined,{signal,maxBytes:530432});
    if(!Array.isArray(rows)||rows.length>mints.length||new Set(rows.map(r=>r?.mint)).size!==rows.length||rows.some(r=>!mints.includes(r?.mint)))throw Error('INVALID_QUALIFICATION_COHORT_RESPONSE');
    const row=rows.find(row=>continuationDecision(row,now()).eligible);
    return row?{mint:row.mint}:null;
   }
   const row=await call('rpc/scanner_next_progressive_candidate_v1',{},undefined,{signal,maxBytes:1024});
   if(row?.status==='idle')return null;
   if(row?.status!=='candidate'||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(row.mint||''))throw Error('INVALID_SCHEDULER_RESPONSE');
   return {mint:row.mint};
  },
  async selectProgressiveCandidates({after='',limit=16,signal}={}){
   if(env.SCANNER_PROGRESSIVE_CONTINUATION_ENABLED!=='1')return [];
   if(!Number.isInteger(limit)||limit<1||limit>64||typeof after!=='string'||after!==''&&!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(after))throw Error('INVALID_CANDIDATE_PAGE');
   const rows=await call('rpc/scanner_select_progressive_candidates_v1',{p_after:after,p_limit:limit},undefined,{signal,maxBytes:8192});
   if(!Array.isArray(rows)||rows.length>limit||rows.some(r=>!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(r?.mint||'')))throw Error('INVALID_CANDIDATE_RESPONSE');
   return rows;
  },
  async expireForContinuation(mint,previous){
   if(env.SCANNER_PROGRESSIVE_CONTINUATION_ENABLED!=='1'||previous?.mint!==mint||!continuationDecision(previous,now()).eligible)return false;
   // Compare-and-set the exact completed observation; never expire a running lease.
   await call('scanner_token_investigations?mint=eq.'+encodeURIComponent(mint)+'&status=eq.complete&updated_at=eq.'+encodeURIComponent(previous.updated_at),{expires_at:new Date(0).toISOString()},'PATCH');
   return true;
  },
  async claim(mint){const owner=randomUUID();const rpc=env.SCANNER_PROGRESSIVE_CONTINUATION_ENABLED==='1'?'rpc/scanner_claim_progressive_investigation_v1':'rpc/scanner_claim_investigation_v1';const r=await call(rpc,{p_mint:mint,p_owner:owner});return {...r,owner};},
  async finish(mint,owner,observation,{originReceipts=[],originReceiptSources={}}={}){
   const enabled=env.SCANNER_GENERIC_ORIGIN_ARCHIVE_ENABLED==='1'&&env.SCANNER_GENERIC_ORIGIN_ARCHIVE_SCHEMA_VERIFIED==='20261130162353';
   let path='rpc/scanner_finish_investigation_v1',body={p_mint:mint,p_owner:owner,p_observation:observation};
   if(enabled){const archive=buildGenericMintArchive({mint,receipts:originReceipts,sourceSha:env.VERCEL_GIT_COMMIT_SHA,receiptSources:originReceiptSources,observedAt:observation.observedAt});const retained=(observation.genericOriginArchiveStatus?.diagnostics||[]).filter(d=>/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(d.signature||'')&&(/^[a-f0-9]{64}$/.test(d.receiptHash||'')||d.reason==='full_original_receipt_unavailable'&&/^[a-f0-9]{64}$/.test(d.partialCacheHash||''))&&!archive.packets.some(p=>p.receipt_hash===d.receiptHash));const diagnostics=[...new Map([...retained,...archive.diagnostics].map(d=>[(d.signature||'')+':'+(d.receiptHash||'')+':'+d.reason,d])).values()].slice(0,24);const archiveStatus={status:archive.complete&&diagnostics.length===0?'prepared_atomic_commit':'partial_prepared_atomic_commit',diagnostics,historyComplete:false};if(postgresJsonbTextBytes({...observation,genericOriginArchiveStatus:archiveStatus})<=INVESTIGATION_OBSERVATION_BYTES)observation.genericOriginArchiveStatus=archiveStatus;path='rpc/scanner_finish_investigation_with_origin_v1';body={...body,p_source_sha:env.VERCEL_GIT_COMMIT_SHA,p_archive:archive.packets};}
   const r=await call(path,body);if(r!==true)throw Error('INVESTIGATION_SAVE_UNCONFIRMED');
  }
 };
}
export function publicTokenObservation(observation,now=Date.now()){if(!observation||typeof observation!=='object')return observation;const fact=produceCreatorOriginRoleFact(observation,{now});const {receiptRecovery,creatorOriginRoleFact:retainedRoleFact,genericOriginArchiveCheckpoint,genericOriginArchiveStatus,transactionCacheProvenance,transactionCache,originDiscoveryCheckpoint,creatorHistoryCheckpoint,creatorArchiveRevalidationCheckpoint,creatorHistoryRetrievalPages,jupiterLockControlInputs,...visible}=observation;if(fact)visible.creatorOriginRoleFact=fact;visible.tokenOriginEvidence=genericMintOriginEvidence(observation.mint,transactionCache||[]);visible.mintCreation=projectMintCreation(observation,null,now);if(visible.adaptiveCreator){const {checkpoint,...publicHistory}=visible.adaptiveCreator;visible.adaptiveCreator=publicHistory;}if(Array.isArray(visible.materialTransferInvestigations))visible.materialTransferInvestigations=visible.materialTransferInvestigations.map(r=>{if(!r.recipientHistory)return r;const {checkpoint,diagnostics,...history}=r.recipientHistory;return {...r,recipientHistory:history};});return visible;}
export function publicInvestigation(row,now=Date.now()){
 if(!row)return {status:'evidence_unavailable',reason:'bounded_investigation_not_started'};
 if(row.status==='running')return Date.parse(row.lease_until)>now?{status:'assessment_in_progress'}:{status:'evidence_unavailable',reason:'bounded_execution_interrupted'};
 if(Date.parse(row.expires_at)<=now)return {status:'evidence_unavailable',reason:'cached_observation_expired'};
 return publicTokenObservation(row.observation,now);
}
