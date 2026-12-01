// Offline append-only supplement to an immutable FAILED qualification capture.
// No discovery query, event classifier, engine input or production evidence write.
import {createHash,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {scannerContext} from '../../mvp/wallet-signal/lib/scannerRequestContext.mjs';
import {installScannerProviderGuard} from '../../mvp/wallet-signal/lib/scannerProviderGuard.mjs';
import {createScannerEngineeringQuotaStore} from '../../mvp/wallet-signal/lib/scannerQuotaStore.mjs';
import {validatePostCaptureSet,createReferenceMinuteScheduler,readReferenceRpcResponse} from './independent-reference.mjs';
export const SUPPLEMENT_LIMITS=Object.freeze({batches:3,rpcPerBatch:18,totalBytesPerMint:1000000,receiptBytes:96000});
const address=x=>typeof x==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x),signature=x=>typeof x==='string'&&/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(x),runId=x=>typeof x==='string'&&/^[1-9][0-9]*-[1-9][0-9]*$/.test(x),sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const bytes=x=>Buffer.byteLength(JSON.stringify(x)),hash=x=>createHash('sha256').update(x).digest('hex');
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
function validReceipt(tx,expected){try{return !!tx&&typeof tx==='object'&&tx.transaction?.signatures?.[0]===expected&&signature(expected)&&tx.meta?.err===null&&['legacy',0,1].includes(tx.version)&&Number.isSafeInteger(tx.slot)&&tx.slot>=0&&Number.isSafeInteger(tx.blockTime)&&tx.blockTime>0&&Array.isArray(tx.transaction?.message?.accountKeys)&&Array.isArray(tx.transaction?.message?.instructions);}catch{return false;}}
function rawProblem(tx,sig,limit){if(tx===null)return 'transaction_unavailable';if(tx?.meta?.err!==undefined&&tx.meta.err!==null)return 'failed_transaction';if(!validReceipt(tx,sig))return 'malformed_transaction';return bytes(tx)>limit?'receipt_byte_limit':null;}
const errorCode=e=>['REFERENCE_RPC_METHOD_UNAVAILABLE','REFERENCE_PROVIDER_UNAVAILABLE','REFERENCE_RESPONSE_LIMIT','REFERENCE_JSON_INVALID','REFERENCE_LOCAL_MINUTE_LIMIT','SUPPLEMENT_BATCH_REQUEST_LIMIT','SUPPLEMENT_DEADLINE','SUPPLEMENT_ADMISSION_UNAVAILABLE','SUPPLEMENT_VAULT_UNAVAILABLE'].includes(e?.code||e?.message)?String(e.code||e.message).toLowerCase():e?.name==='AbortError'||e?.name==='TimeoutError'?'supplement_deadline':'reference_provider_unavailable';
/** Real workflow run/attempt supplies the new row identity. Source capture and
 * collector commits remain explicit distinct provenance; no invented attempt. */
export function supplementWorkflowContext(env){
 if(env.GITHUB_ACTIONS!=='true'||env.GITHUB_EVENT_NAME!=='push'||env.GITHUB_REPOSITORY!=='doom404official-collab/DOOM404'||env.GITHUB_REF!=='refs/heads/qualification/autonomous-engine-20261128'||env.SUPPLEMENT_REFERENCE_ONLY!=='1'||!/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID||'')||!/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ATTEMPT||'')||!sha(env.GITHUB_SHA))throw Error('TRUSTED_SUPPLEMENT_CONTEXT_REQUIRED');
 const run=env.GITHUB_RUN_ID+'-'+env.GITHUB_RUN_ATTEMPT,sourceRun=env.SOURCE_OBSERVATION_RUN_ID,candidateSha=env.SOURCE_CANDIDATE_SHA;
 if(!runId(sourceRun)||!sha(candidateSha)||run===sourceRun)throw Error('INVALID_SUPPLEMENT_SOURCE_IDENTITY');
 const expected=Number(env.SOURCE_EXPECTED_REFERENCE_TOKENS);if(![10,20].includes(expected))throw Error('INVALID_SUPPLEMENT_SOURCE_SET');
 return {run,sourceRun,candidateSha,collectorSha:env.GITHUB_SHA,expected};
}
/** Derive only missing assertion-selected raw receipts from frozen source rows.
 * The original all-selected-cold/warm gate is reused unchanged. Discovery pages
 * are inspected solely to avoid fetching a raw receipt already present. */
export function planAssertionSupplement({sourceReferences,captures,priorSupplements=[],sourceRun,candidateSha,expected=10}={}){
 if(!runId(sourceRun)||!sha(candidateSha)||!Array.isArray(sourceReferences)||sourceReferences.length!==expected||![10,20].includes(expected))throw Error('INVALID_SUPPLEMENT_SOURCE_SET');
 const mints=sourceReferences.map(r=>r.mint);if(new Set(mints).size!==expected||mints.some(m=>!address(m)))throw Error('INVALID_SUPPLEMENT_SOURCE_SET');
 const pairs=validatePostCaptureSet({rows:captures,selected:mints,expected}),perMint=[],queue=[];
 const finalCaptureAt=Math.max(...captures.map(r=>Date.parse(r.captured_at)));
 for(const row of sourceReferences){
  const mint=row.mint,reference=row.reference,pair=pairs.get(mint);
  if(row.run_id!==sourceRun||row.candidate_sha!==candidateSha||reference?.mint!==mint||!Number.isFinite(Date.parse(row.captured_at))||Date.parse(row.captured_at)<finalCaptureAt||!Array.isArray(reference.assertionVerification?.expectedSignatures)||reference.assertionVerification.signatureOverflowCount!==0||reference.assertionVerification.invalidAssertionCount!==0)throw Error('INVALID_FROZEN_REFERENCE');
  const asserted=new Set();for(const capture of [pair.cold,pair.warm]){const c=capture.observation.creator;if(c?.events===undefined)continue;if(!Array.isArray(c.events))throw Error('INVALID_FROZEN_ASSERTIONS');for(const e of c.events){if(!signature(e?.signature)||e.mint!==mint||e.creator!==c.creator)throw Error('INVALID_FROZEN_ASSERTIONS');asserted.add(e.signature);}}
  const expectedSignatures=[...asserted].sort(),recorded=[...reference.assertionVerification.expectedSignatures].sort();if(new Set(recorded).size!==recorded.length||reference.assertionVerification.expectedSignatureCount!==expectedSignatures.length||JSON.stringify(recorded)!==JSON.stringify(expectedSignatures))throw Error('SOURCE_ASSERTION_SET_MISMATCH');
  const receipts=new Map(),conflicting=new Set(),priorRuns=new Set();
  const retain=tx=>{const sig=tx?.transaction?.signatures?.[0];if(!asserted.has(sig)||!validReceipt(tx,sig))return;const digest=hash(JSON.stringify(canonical(tx))),old=receipts.get(sig);if(old&&old!==digest){receipts.delete(sig);conflicting.add(sig);}else if(!conflicting.has(sig))receipts.set(sig,digest);};
  for(const tx of [...(reference.originPage?.data||[]),...(reference.tokenAccountPage?.data||[]),...(reference.assertionVerification.receipts||[]).map(r=>r.transaction)])retain(tx);
  for(const prior of priorSupplements){const p=prior.reference;if(prior.mint!==mint||prior.candidate_sha!==candidateSha||!runId(prior.run_id)||p?.sourceObservationRunId!==sourceRun||p.sourceCandidateSha!==candidateSha||p.mint!==mint||p.sourceScope!=='assertion_selected_supplement_not_independent_discovery')continue;priorRuns.add(prior.run_id);for(const r of p.assertionVerification?.receipts||[])retain(r.transaction);}
  const missing=expectedSignatures.filter(s=>!receipts.has(s));
  const item={mint,sourceReferenceCapturedAt:row.captured_at,expectedSignatureCount:expectedSignatures.length,alreadyCapturedCount:receipts.size,missingSignatures:missing,sourceConflictSignatures:[...conflicting].sort(),priorSupplementRunIds:[...priorRuns].sort()};perMint.push(item);for(const sig of missing)queue.push({mint,signature:sig});
 }
 queue.sort((a,b)=>a.mint.localeCompare(b.mint)||a.signature.localeCompare(b.signature));const chosen=queue.slice(0,SUPPLEMENT_LIMITS.batches*SUPPLEMENT_LIMITS.rpcPerBatch),batches=[];for(let i=0;i<chosen.length;i+=SUPPLEMENT_LIMITS.rpcPerBatch)batches.push(chosen.slice(i,i+SUPPLEMENT_LIMITS.rpcPerBatch));
 return {schemaVersion:1,sourceRun,candidateSha,mints,postCaptureGate:{selectedTokens:expected,coldCaptures:expected,warmCaptures:expected,complete:true},perMint,batches,unplanned:queue.slice(chosen.length).map(r=>({...r,reason:'supplement_batch_cap'})),missingCount:queue.length,plannedRequests:chosen.length,plannedBatches:batches.length,originalFailedQualificationUnchanged:true};
}
/** Finite sequential batches. runBatch must acquire the EXISTING admitted route,
 * execute at most18 charged getTransaction reads, drain, and finish that lease
 * before returning. The collector never relaxes a route/global/provider budget. */
export async function collectAssertionSupplement({plan,run,collectorSha,runBatch,now=Date.now,limits={}}={}){
 if(!runId(run)||run===plan?.sourceRun||!sha(collectorSha)||typeof runBatch!=='function'||plan?.postCaptureGate?.complete!==true||!Array.isArray(plan.batches)||plan.batches.length>3||plan.batches.some(b=>!Array.isArray(b)||b.length>18))throw Error('INVALID_SUPPLEMENT_PLAN');
 if(!Array.isArray(plan.perMint)||plan.perMint.some(p=>!Array.isArray(p.missingSignatures)))throw Error('INVALID_SUPPLEMENT_PLAN');
 const allowed=new Set(plan.perMint.flatMap(p=>p.missingSignatures.map(s=>p.mint+':'+s))),plannedIds=new Set();
 if(!runId(plan.sourceRun)||!sha(plan.candidateSha)||!Array.isArray(plan.perMint)||!Array.isArray(plan.unplanned))throw Error('INVALID_SUPPLEMENT_PLAN');
 for(const batch of plan.batches){if(!batch.length)throw Error('INVALID_SUPPLEMENT_PLAN');for(const t of batch){const id=t?.mint+':'+t?.signature;if(!address(t?.mint)||!signature(t?.signature)||!allowed.has(id)||plannedIds.has(id))throw Error('INVALID_SUPPLEMENT_PLAN');plannedIds.add(id);}}
 if(plan.plannedRequests!==plannedIds.size||plan.plannedBatches!==plan.batches.length)throw Error('INVALID_SUPPLEMENT_PLAN');
 const cap={...SUPPLEMENT_LIMITS,...limits};if(!Number.isInteger(cap.totalBytesPerMint)||cap.totalBytesPerMint<1||cap.totalBytesPerMint>SUPPLEMENT_LIMITS.totalBytesPerMint||!Number.isInteger(cap.receiptBytes)||cap.receiptBytes<1||cap.receiptBytes>SUPPLEMENT_LIMITS.receiptBytes)throw Error('INVALID_SUPPLEMENT_LIMIT');
 const records=new Map(),batchMetrics=[];const collectedAt=new Date(now()).toISOString();
 for(const p of plan.perMint.filter(p=>p.missingSignatures.length))records.set(p.mint,{mint:p.mint,sourceObservationRunId:plan.sourceRun,sourceCandidateSha:plan.candidateSha,sourceReferenceCapturedAt:p.sourceReferenceCapturedAt,supplementRunId:run,supplementCollectorSha:collectorSha,collectedAt,sourceProvider:'helius',sourceScope:'assertion_selected_supplement_not_independent_discovery',postCaptureGate:plan.postCaptureGate,originalFailedQualificationUnchanged:true,classificationPerformed:false,originPage:null,tokenAccountPage:null,assertionVerification:{schemaVersion:1,referenceScope:'assertion_selected_supplement_not_independent_discovery',originalExpectedSignatureCount:p.expectedSignatureCount,alreadyCapturedCount:p.alreadyCapturedCount,expectedSignatures:p.missingSignatures,receipts:[],unfetched:[],requestedCount:0,complete:false,classificationPerformed:false,priorSupplementRunIds:p.priorSupplementRunIds,sourceConflictSignatures:p.sourceConflictSignatures}});
 for(const r of plan.unplanned){records.get(r.mint).assertionVerification.unfetched.push({signature:r.signature,reason:r.reason});}
 const reserve=r=>Math.min(20000,r.assertionVerification.expectedSignatures.length*200+2048);
 for(let index=0;index<plan.batches.length;index++){
  const batch=plan.batches[index],done=new Set();let attempted=0;
  try{const metadata=await runBatch({index,plannedCalls:batch.length},async rpc=>{
   for(const target of batch){const r=records.get(target.mint),v=r.assertionVerification,sig=target.signature;done.add(target.mint+':'+sig);
    if(bytes(r)+reserve(r)>=cap.totalBytesPerMint){v.unfetched.push({signature:sig,reason:'supplement_total_byte_limit'});continue;}
    if(attempted>=18)throw Error('SUPPLEMENT_BATCH_REQUEST_LIMIT');attempted++;v.requestedCount++;
    let tx;try{tx=await rpc('getTransaction',[sig,{encoding:'jsonParsed',commitment:'finalized',maxSupportedTransactionVersion:1}]);}catch(error){v.unfetched.push({signature:sig,reason:errorCode(error)});continue;}
    const problem=rawProblem(tx,sig,cap.receiptBytes);if(problem){v.unfetched.push({signature:sig,reason:problem});continue;}
    const receipt={signature:sig,transaction:tx,sourceProvider:'helius',sourceMethod:'getTransaction',referenceScope:'assertion_selected_supplement_not_independent_discovery',collectedAt:new Date(now()).toISOString(),batchIndex:index};v.receipts.push(receipt);if(bytes(r)+reserve(r)>cap.totalBytesPerMint){v.receipts.pop();v.unfetched.push({signature:sig,reason:'supplement_total_byte_limit'});}
   }
  });batchMetrics.push({batchIndex:index,plannedCalls:batch.length,attemptedCalls:attempted,...metadata});}
  catch(error){for(const target of batch)if(!done.has(target.mint+':'+target.signature))records.get(target.mint).assertionVerification.unfetched.push({signature:target.signature,reason:errorCode(error)});batchMetrics.push({batchIndex:index,plannedCalls:batch.length,attemptedCalls:attempted,status:'batch_unavailable',reason:errorCode(error)});}
 }
 for(const r of records.values()){const v=r.assertionVerification,ids=new Set(v.receipts.map(x=>x.signature));v.retrievedCount=ids.size;v.complete=v.unfetched.length===0&&ids.size===v.expectedSignatures.length;r.completenessScope='Only missing raw assertion receipts in this append-only supplement plan; independent classification and original failed verdict remain separate.';if(bytes(r)>cap.totalBytesPerMint)throw Error('SUPPLEMENT_TOTAL_BYTE_LIMIT');}
 return {records:[...records.values()],metrics:{sourceObservationRunId:plan.sourceRun,candidateSha:plan.candidateSha,supplementRunId:run,missingAtStart:plan.missingCount,plannedRequests:plan.plannedRequests,batches:batchMetrics,totalReceipts:[...records.values()].reduce((n,r)=>n+r.assertionVerification.receipts.length,0),unfetched:[...records.values()].reduce((n,r)=>n+r.assertionVerification.unfetched.length,0),originalFailedQualificationUnchanged:true}};
}
export async function runAssertionSupplement({env=process.env,native=globalThis.fetch,guardedFetch=globalThis.fetch,log=console.log}={}){
 const context=supplementWorkflowContext(env),root=env.SUPABASE_URL?.replace(/\/$/,''),endpoint=env.HELIUS_RPC_URL;
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(root||'')||!env.SUPABASE_SERVICE_ROLE_KEY||!endpoint||new URL(endpoint).protocol!=='https:')throw Error('SUPPLEMENT_CREDENTIALS_UNAVAILABLE');
 async function vault(path,body){const r=await native(root+'/rest/v1/'+path,{method:body===undefined?'GET':'POST',headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY,'content-type':'application/json',Prefer:'return=minimal'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(4000)});if(!r.ok)throw Error('SUPPLEMENT_VAULT_UNAVAILABLE');return r.status===204||r.headers.get('content-length')==='0'?null:r.json();}
 const where='run_id=eq.'+context.sourceRun+'&candidate_sha=eq.'+context.candidateSha;
 const sourceReferences=await vault('scanner_qualification_references?'+where+'&select=run_id,candidate_sha,mint,reference,captured_at');
 if(!Array.isArray(sourceReferences)||sourceReferences.length!==context.expected)throw Error('INVALID_SUPPLEMENT_SOURCE_SET');const mints=sourceReferences.map(r=>r.mint);if(mints.some(m=>!address(m))||new Set(mints).size!==context.expected)throw Error('INVALID_SUPPLEMENT_SOURCE_SET');
 const filter='candidate_sha=eq.'+context.candidateSha+'&mint=in.('+mints.join(',')+')';
 const captures=await vault('scanner_qualification_observations?'+where+'&mint=in.('+mints.join(',')+')&select=mint,phase,observation,captured_at');
 const priorSupplements=await vault('scanner_qualification_references?'+filter+'&reference->>sourceObservationRunId=eq.'+context.sourceRun+'&select=run_id,candidate_sha,mint,reference,captured_at&limit=64');
 if(!Array.isArray(priorSupplements)||priorSupplements.length>=64)throw Error('PRIOR_SUPPLEMENT_SCOPE_LIMIT');
 const existing=await vault('scanner_qualification_references?run_id=eq.'+context.run+'&candidate_sha=eq.'+context.candidateSha+'&select=mint');if(!Array.isArray(existing)||existing.length)throw Error('SUPPLEMENT_RUN_ALREADY_RETAINED');
 const plan=planAssertionSupplement({sourceReferences,captures,priorSupplements,sourceRun:context.sourceRun,candidateSha:context.candidateSha,expected:context.expected}),scheduler=createReferenceMinuteScheduler();
 const capacity=createScannerEngineeringQuotaStore({env,fetchImpl:native});
 log(JSON.stringify({sourceObservationRunId:context.sourceRun,candidateSha:context.candidateSha,supplementRunId:context.run,sourceMints:plan.mints.length,missingAssertionReceipts:plan.missingCount,plannedBatches:plan.plannedBatches,plannedRequests:plan.plannedRequests,scope:'append_only_offline_precision_review_supplement'}));
 const result=await collectAssertionSupplement({plan,run:context.run,collectorSha:context.collectorSha,runBatch:async({index,plannedCalls},work)=>{
  const scheduling=await scheduler.beforeAdmission(plannedCalls),lease=randomUUID(),admit=await capacity.admit({p_client:hash('doom404-autonomous-qualification'),p_key:hash('assertion-supplement:'+context.run+context.candidateSha+index),p_route:'token-investigation',p_id:lease});if(admit?.status!=='ADMITTED'||admit.lease!==lease)throw Error('SUPPLEMENT_ADMISSION_UNAVAILABLE');
  const controller=new AbortController(),ctx={lease,controller,closed:false,store:capacity,providerPolicyEnv:env},timer=setTimeout(()=>controller.abort(),34000),started=performance.now(),attemptStarts=[];let calls=0;
  try{await scannerContext.run(ctx,()=>work(async(method,params)=>{controller.signal.throwIfAborted();if(method!=='getTransaction'||calls>=18)throw Error('SUPPLEMENT_BATCH_REQUEST_LIMIT');calls++;attemptStarts.push(scheduler.recordAttempt());const response=await guardedFetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:calls,method,params}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(3500)])});return readReferenceRpcResponse(response,{expectedId:calls});}));return {status:'batch_finished',requests:calls,providerAttempts:ctx.attempts,durationMs:Math.round(performance.now()-started),scheduling:{...scheduling,attemptStarts}};}
  finally{clearTimeout(timer);ctx.closed=true;controller.abort();await capacity.finish({p_id:lease,p_body:null,p_status:200});}
 }});
 for(const reference of result.records){const status=reference.assertionVerification.receipts.length?'captured_unreviewed':'retrieval_unavailable';await vault('scanner_qualification_references',{run_id:context.run,candidate_sha:context.candidateSha,mint:reference.mint,source_provider:'helius',reference_status:status,reference,metrics:{scope:'append_only_assertion_supplement_not_new_qualification',sourceObservationRunId:context.sourceRun,supplementRunId:context.run,totalReferenceBytes:bytes(reference),requests:reference.assertionVerification.requestedCount,receipts:reference.assertionVerification.receipts.length,unfetched:reference.assertionVerification.unfetched.length,batches:result.metrics.batches}});log(JSON.stringify({mint:reference.mint,supplementRunId:context.run,referenceStatus:status,receipts:reference.assertionVerification.receipts.length,unfetched:reference.assertionVerification.unfetched.length,rawReceiptCaptureComplete:reference.assertionVerification.complete,persisted:true,originalFailedQualificationUnchanged:true}));}
 return result.metrics;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const native=globalThis.fetch;installScannerProviderGuard();await runAssertionSupplement({native,guardedFetch:globalThis.fetch});}
