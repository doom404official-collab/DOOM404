// Offline post-capture evidence collection only. No proof producer or reference
// input is imported into the normal scanner. Raw receipts stay in private Vault.
import {createHash,randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {scannerContext} from '../../mvp/wallet-signal/lib/scannerRequestContext.mjs';
import {installScannerProviderGuard} from '../../mvp/wallet-signal/lib/scannerProviderGuard.mjs';
import {createScannerEngineeringQuotaStore} from '../../mvp/wallet-signal/lib/scannerQuotaStore.mjs';
export const REFERENCE_LIMITS=Object.freeze({rpcCalls:18,totalBytes:1000000,receiptBytes:96000,responseBytes:1000000,assertionSignatures:1024});
const address=x=>typeof x==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x);
const signature=x=>typeof x==='string'&&/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(x);
const bytes=x=>Buffer.byteLength(JSON.stringify(x));
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const failureCode=error=>['REFERENCE_REQUEST_LIMIT','REFERENCE_PROVIDER_UNAVAILABLE','REFERENCE_RESPONSE_LIMIT','REFERENCE_RPC_METHOD_UNAVAILABLE','REFERENCE_JSON_INVALID','REFERENCE_DEADLINE','REFERENCE_RECEIPT_LIMIT','REFERENCE_LOCAL_MINUTE_LIMIT'].includes(error?.code||error?.message)?(error.code||error.message).toLowerCase():error?.name==='AbortError'||error?.name==='TimeoutError'?'reference_deadline':'reference_provider_unavailable';
/** Offline-only conservative own-attempt scheduling. Reserve headroom before
 * acquiring a lease; each UTC-minute counter records actual logical RPC starts.
 * Other traffic and dispatch-time quotas remain subject to the shared DB guard. */
export function createReferenceMinuteScheduler({now=Date.now,sleep=ms=>delay(ms),minuteLimit=30}={}){
 if(!Number.isInteger(minuteLimit)||minuteLimit<18||minuteLimit>30)throw Error('INVALID_REFERENCE_MINUTE_LIMIT');
 const counts=new Map();
 const bucket=()=>{const t=now();if(!Number.isFinite(t)||t<0)throw Error('INVALID_REFERENCE_CLOCK');return Math.floor(t/60000);};
 return {
  async beforeAdmission(plannedCalls){if(!Number.isInteger(plannedCalls)||plannedCalls<1||plannedCalls>REFERENCE_LIMITS.rpcCalls)throw Error('INVALID_REFERENCE_PLAN');let waitedMs=0;while(true){const minute=bucket(),used=counts.get(minute)||0;if(used+plannedCalls<=minuteLimit)return {plannedCalls,waitedMs,minute,ownAttemptsAlreadyInMinute:used};const ms=Math.min(1000,60000-(now()%60000));await sleep(ms);waitedMs+=ms;}},
  recordAttempt(){const minute=bucket(),used=counts.get(minute)||0;if(used>=minuteLimit)throw Error('REFERENCE_LOCAL_MINUTE_LIMIT');counts.set(minute,used+1);return {attemptedAt:new Date(now()).toISOString(),minute,ownAttemptInMinute:used+1};},
  snapshot(){return [...counts].map(([minute,attempts])=>({minute,attempts}));}
 };
}
export function plannedReferenceCalls({cold,warm}={}){
 const signatures=new Set([cold,warm].flatMap(row=>Array.isArray(row?.observation?.creator?.events)?row.observation.creator.events:[]).map(e=>e?.signature).filter(signature));
 return Math.min(REFERENCE_LIMITS.rpcCalls,2+signatures.size);
}
/** All selected mint-only cold AND warm snapshots must exist before any
 * independent request. Duplicate/wrong-token/late or malformed captures fail closed. */
export function validatePostCaptureSet({rows,selected,expected=selected?.length||20}={}){
 if(!Array.isArray(rows)||!Number.isInteger(expected)||expected<1||expected>20||rows.length!==expected*2)throw Error('ALL_BLIND_RESULTS_MUST_PRECEDE_REFERENCE_COLLECTION');
 if(selected&&(!Array.isArray(selected)||selected.length!==expected||new Set(selected).size!==expected||selected.some(m=>!address(m))))throw Error('INVALID_REFERENCE_MINT_SET');
 const groups=new Map();
 for(const row of rows){if(!address(row?.mint)||!['cold','warm'].includes(row.phase)||row.observation?.mint!==row.mint||row.observation.status!=='investigation_completed'||!Number.isFinite(Date.parse(row.captured_at))||selected&&!selected.includes(row.mint))throw Error('ALL_BLIND_RESULTS_MUST_PRECEDE_REFERENCE_COLLECTION');const pair=groups.get(row.mint)||{};if(pair[row.phase])throw Error('ALL_BLIND_RESULTS_MUST_PRECEDE_REFERENCE_COLLECTION');pair[row.phase]=row;groups.set(row.mint,pair);}
 if(groups.size!==expected||[...groups.values()].some(p=>!p.cold||!p.warm||Date.parse(p.warm.captured_at)<Date.parse(p.cold.captured_at)))throw Error('ALL_BLIND_RESULTS_MUST_PRECEDE_REFERENCE_COLLECTION');
 return groups;
}
function receiptProblem(tx,expected,maxBytes){
 if(tx===null)return 'transaction_unavailable';
 if(!tx||typeof tx!=='object'||!signature(tx.transaction?.signatures?.[0])||expected&&tx.transaction.signatures[0]!==expected||!Number.isSafeInteger(tx.slot)||tx.slot<0||!Number.isSafeInteger(tx.blockTime)||tx.blockTime<=0||!['legacy',0,1].includes(tx.version)||!Array.isArray(tx.transaction?.message?.accountKeys)||!Array.isArray(tx.transaction?.message?.instructions)||!Object.hasOwn(tx.meta||{},'err'))return 'malformed_transaction';
 if(tx.meta.err!==null)return 'failed_transaction';
 if(bytes(tx)>maxBytes)return 'receipt_byte_limit';
 return null;
}
/** Transport response bounds precede JSON decoding; truncated bytes never become
 * a partial receipt. Caller/guard retains the existing admitted deadline. */
export async function readReferenceRpcResponse(response,{maxBytes=REFERENCE_LIMITS.responseBytes,expectedId}={}){
 if(!response?.ok)throw Error('REFERENCE_PROVIDER_UNAVAILABLE');
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>REFERENCE_LIMITS.responseBytes)throw Error('REFERENCE_RESPONSE_LIMIT');
 const reader=response.body?.getReader();if(!reader)throw Error('REFERENCE_JSON_INVALID');const chunks=[];let size=0;
 try{while(true){const q=await reader.read();if(q.done)break;size+=q.value.byteLength;if(size>maxBytes){await reader.cancel();throw Error('REFERENCE_RESPONSE_LIMIT');}chunks.push(q.value);}}finally{reader.releaseLock();}
 let payload;try{payload=JSON.parse(Buffer.concat(chunks).toString());}catch{throw Error('REFERENCE_JSON_INVALID');}
 if(expectedId!==undefined&&(payload?.jsonrpc!=='2.0'||payload?.id!==expectedId))throw Error('REFERENCE_JSON_INVALID');
 if(payload?.error)throw Error('REFERENCE_RPC_METHOD_UNAVAILABLE');if(!payload||!Object.hasOwn(payload,'result'))throw Error('REFERENCE_JSON_INVALID');return payload.result;
}
/** Independent discovery pages support a bounded recall denominator. The second
 * receipt set is assertion-selected, solely for postscan precision review; it
 * does not enlarge the independently discovered recall denominator. No event is
 * classified here and no engine decoder is consulted. */
export async function collectPostScanReference({mint,cold,warm,rpc,now=Date.now,limits={}}={}){
 validatePostCaptureSet({rows:[cold,warm],selected:[mint],expected:1});if(typeof rpc!=='function')throw Error('REFERENCE_TRANSPORT_REQUIRED');
 const cap={...REFERENCE_LIMITS,...limits};for(const k of ['rpcCalls','totalBytes','receiptBytes','assertionSignatures'])if(!Number.isSafeInteger(cap[k])||cap[k]<1||cap[k]>REFERENCE_LIMITS[k])throw Error('INVALID_REFERENCE_LIMIT');
 const collectedAt=new Date(now()).toISOString();if(Date.parse(collectedAt)<Math.max(Date.parse(cold.captured_at),Date.parse(warm.captured_at)))throw Error('ALL_BLIND_RESULTS_MUST_PRECEDE_REFERENCE_COLLECTION');
 let calls=0,reused=0,retrieved=0,invalidAssertions=0;const expected=new Set();
 for(const row of [cold,warm]){const creator=row.observation.creator,events=creator?.events;if(events===undefined)continue;if(!Array.isArray(events)){invalidAssertions++;continue;}for(const e of events){if(!signature(e?.signature)||e.mint!==mint||typeof creator.creator!=='string'||e.creator!==creator.creator){invalidAssertions++;continue;}expected.add(e.signature);}}
 const allExpected=[...expected].sort(),expectedSignatures=allExpected.slice(0,cap.assertionSignatures),assertionOverflow=allExpected.length-expectedSignatures.length;
 const reference={mint,sourceProvider:'helius',sourceScope:'Independent postscan discovery pages plus separate assertion-selected precision receipts; no event classification performed.',initialScannerCapturedAt:cold.captured_at,lastScannerCapturedAt:warm.captured_at,collectedAt,scannerAssertedCreator:cold.observation.creator?.creator||null,originPage:null,tokenAccountPage:null,tokenAccountAddress:null,failures:[],assertionVerification:{schemaVersion:1,referenceScope:'assertion_selected_not_independent_discovery',expectedSignatures,expectedSignatureCount:allExpected.length,invalidAssertionCount:invalidAssertions,signatureOverflowCount:assertionOverflow,receipts:[],unfetched:[],requestedCount:0,reusedCount:0,retrievedCount:0,complete:false,classificationPerformed:false}};
 const fits=()=>bytes(reference)<=cap.totalBytes;
 if(!fits())throw Error('REFERENCE_TOTAL_BYTE_LIMIT');
 // Reserve bounded status space up front; raw receipts cannot crowd out every
 // missing-assertion reason. The hard final cap is checked again before return.
 const reserve=Math.min(200000,expectedSignatures.length*200+4096);
 const receiptFits=()=>bytes(reference)+reserve<=cap.totalBytes;
 const read=async(method,params)=>{if(calls>=cap.rpcCalls)throw Error('REFERENCE_REQUEST_LIMIT');calls++;return rpc(method,params);};
 const reusable=new Map(),conflicts=new Set();
 const indexReceipt=(tx,sourceMethod)=>{const sig=tx.transaction.signatures[0],old=reusable.get(sig);if(old&&JSON.stringify(canonical(old.transaction))!==JSON.stringify(canonical(tx))){reusable.delete(sig);conflicts.add(sig);return;}if(!conflicts.has(sig))reusable.set(sig,{transaction:tx,sourceMethod});};
 const options={transactionDetails:'full',sortOrder:'asc',limit:12,commitment:'finalized',encoding:'jsonParsed',maxSupportedTransactionVersion:1,filters:{status:'succeeded'}};
 for(const [field,target,stage]of [['originPage',mint,'independent_mint_origin'],['tokenAccountPage',cold.observation.creatorHistoryCheckpoint?.targetAddress,'independent_account_window']]){
  if(!address(target))continue;if(field==='tokenAccountPage')reference.tokenAccountAddress=target;
  try{const page=await read('getTransactionsForAddress',[target,options]);const cursor=page?.paginationToken??page?.paginationKey??null;if(!Array.isArray(page?.data)||page.data.length>12||cursor!==null&&(typeof cursor!=='string'||cursor.length>2048))throw Error('REFERENCE_JSON_INVALID');
   reference[field]={data:[],...(Object.hasOwn(page,'paginationToken')?{paginationToken:page.paginationToken}:{}),...(Object.hasOwn(page,'paginationKey')?{paginationKey:page.paginationKey}:{})};const seen=new Set();
   for(const tx of page.data){const sig=tx?.transaction?.signatures?.[0],problem=receiptProblem(tx,null,cap.receiptBytes);if(problem){reference.failures.push({stage,signature:signature(sig)?sig:null,reason:problem});continue;}if(seen.has(sig)){const prior=reusable.get(sig);if(prior&&JSON.stringify(canonical(prior.transaction))!==JSON.stringify(canonical(tx))){reusable.delete(sig);conflicts.add(sig);}reference.failures.push({stage,signature:sig,reason:conflicts.has(sig)?'conflicting_discovery_receipts':'duplicate_discovery_signature'});continue;}seen.add(sig);
    reference[field].data.push(tx);if(!receiptFits()){reference[field].data.pop();reference.failures.push({stage,signature:sig,reason:'reference_total_byte_limit'});continue;}indexReceipt(tx,'getTransactionsForAddress');
   }
  }catch(error){reference.failures.push({stage,reason:failureCode(error)});}
 }
 const verification=reference.assertionVerification;
 const missing=(sig,reason)=>verification.unfetched.push({signature:sig,reason});
 for(const sig of expectedSignatures){
  if(conflicts.has(sig)){missing(sig,'conflicting_discovery_receipts');continue;}
  let tx,sourceMethod,reusedDiscoveryReceipt=false;
  const known=reusable.get(sig);
  if(known){tx=known.transaction;sourceMethod=known.sourceMethod;reusedDiscoveryReceipt=true;}
  else{
   if(calls>=cap.rpcCalls){missing(sig,'reference_request_limit');continue;}
   // Avoid spending a charged provider request when no raw receipt can fit.
   if(bytes(reference)+reserve>=cap.totalBytes){missing(sig,'reference_total_byte_limit');continue;}
   verification.requestedCount++;
   try{tx=await read('getTransaction',[sig,{encoding:'jsonParsed',commitment:'finalized',maxSupportedTransactionVersion:1}]);sourceMethod='getTransaction';}
   catch(error){missing(sig,failureCode(error));continue;}
  }
  const problem=receiptProblem(tx,sig,cap.receiptBytes);if(problem){missing(sig,problem);continue;}
  const row={signature:sig,transaction:tx,sourceProvider:'helius',sourceMethod,reusedDiscoveryReceipt,collectedAt,referenceScope:'assertion_selected_not_independent_discovery'};verification.receipts.push(row);
  if(!receiptFits()){verification.receipts.pop();missing(sig,'reference_total_byte_limit');continue;}
  if(reusedDiscoveryReceipt)reused++;else retrieved++;
 }
 verification.reusedCount=reused;verification.retrievedCount=retrieved;verification.complete=invalidAssertions===0&&assertionOverflow===0&&verification.unfetched.length===0&&verification.receipts.length===allExpected.length;
 if(!fits())throw Error('REFERENCE_TOTAL_BYTE_LIMIT');
 return {reference,metrics:{requests:calls,assertionExpected:allExpected.length,assertionReceipts:verification.receipts.length,assertionComplete:verification.complete,totalReferenceBytes:bytes(reference),maximumReferenceBytes:cap.totalBytes,maximumReceiptBytes:cap.receiptBytes,scope:'post_scan_reference_collection_only'}};
}
export async function runIndependentReference({env=process.env,native=globalThis.fetch,guardedFetch=globalThis.fetch,log=console.log}={}){
 const e=env,run=e.REFERENCE_RUN_ID,sha=e.REFERENCE_CANDIDATE_SHA;
 if(e.GITHUB_REPOSITORY!=='doom404official-collab/DOOM404'||e.GITHUB_REF!=='refs/heads/qualification/autonomous-engine-20261128'||!/^\d+-\d+$/.test(run||'')||!/^[a-f0-9]{40}$/.test(sha||''))throw Error('TRUSTED_POST_SCAN_CONTEXT_REQUIRED');
 const root=e.SUPABASE_URL?.replace(/\/$/,''),endpoint=e.HELIUS_RPC_URL;
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(root||'')||!e.SUPABASE_SERVICE_ROLE_KEY||!endpoint||new URL(endpoint).protocol!=='https:')throw Error('REFERENCE_CREDENTIALS_UNAVAILABLE');
 const selected=e.REFERENCE_EXPECTED_MINTS?JSON.parse(e.REFERENCE_EXPECTED_MINTS):null;if(selected&&(!Array.isArray(selected)||![10,20].includes(selected.length)||new Set(selected).size!==selected.length||selected.some(m=>!address(m))))throw Error('INVALID_REFERENCE_MINT_SET');
 async function vault(path,body){const r=await native(root+'/rest/v1/'+path,{method:body===undefined?'GET':'POST',headers:{apikey:e.SUPABASE_SERVICE_ROLE_KEY,authorization:'Bearer '+e.SUPABASE_SERVICE_ROLE_KEY,'content-type':'application/json',Prefer:'return=minimal'},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(4000)});if(!r.ok)throw Error('REFERENCE_VAULT_UNAVAILABLE');return r.status===204||r.headers.get('content-length')==='0'?null:r.json();}
 const rows=await vault('scanner_qualification_observations?run_id=eq.'+run+'&candidate_sha=eq.'+sha+(selected?'&mint=in.('+selected.join(',')+')':'')+'&select=mint,phase,observation,captured_at&order=captured_at.asc,mint.asc,phase.asc'),groups=validatePostCaptureSet({rows,selected});
 const capacity=createScannerEngineeringQuotaStore({env:e,fetchImpl:native});
 const retained=await vault('scanner_qualification_references?run_id=eq.'+run+'&candidate_sha=eq.'+sha+'&select=mint'),alreadyRetained=new Set(retained.map(r=>r.mint)),hash=s=>createHash('sha256').update(s).digest('hex');
 const scheduler=createReferenceMinuteScheduler();
 for(const [mint,pair]of groups){
  if(alreadyRetained.has(mint)){log(JSON.stringify({mint,status:'IMMUTABLE_REFERENCE_ALREADY_RETAINED'}));continue;}
  const scheduling=await scheduler.beforeAdmission(plannedReferenceCalls(pair)),attemptStarts=[];
  const lease=randomUUID(),admit=await capacity.admit({p_client:hash('doom404-autonomous-qualification'),p_key:hash('independent:'+run+sha+mint),p_route:'token-investigation',p_id:lease});
  if(admit.status!=='ADMITTED'){process.exitCode=1;log(JSON.stringify({mint,status:admit.status,scope:'reference_collection'}));continue;}
  const controller=new AbortController(),ctx={lease,controller,closed:false,store:capacity,providerPolicyEnv:e},timer=setTimeout(()=>controller.abort(),34000),started=performance.now();let rpcId=0;
  try{
   const result=await scannerContext.run(ctx,()=>collectPostScanReference({mint,...pair,rpc:async(method,params)=>{controller.signal.throwIfAborted();attemptStarts.push(scheduler.recordAttempt());const id=++rpcId,response=await guardedFetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id,method,params}),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(3500)])});return readReferenceRpcResponse(response,{expectedId:id});}}));
   const reference=result.reference,status=reference.originPage?'captured_unreviewed':'retrieval_unavailable';
   await vault('scanner_qualification_references',{run_id:run,candidate_sha:sha,mint,source_provider:'helius',reference_status:status,reference,metrics:{...result.metrics,providerAttempts:ctx.attempts,referenceMinuteScheduling:{...scheduling,attemptStarts,scope:'own_logical_rpc_attempt_starts_shared_database_guard_authoritative'},durationMs:Math.round(performance.now()-started)}});
   log(JSON.stringify({mint,referenceStatus:status,requests:result.metrics.requests,originReceipts:reference.originPage?.data?.length||0,accountReceipts:reference.tokenAccountPage?.data?.length||0,assertionReceipts:reference.assertionVerification.receipts.length,unfetchedAssertions:reference.assertionVerification.unfetched.length,assertionReceiptCaptureComplete:reference.assertionVerification.complete,persisted:true}));
  }catch{log(JSON.stringify({mint,status:'REFERENCE_COLLECTION_FAILED'}));process.exitCode=1;}
  finally{clearTimeout(timer);ctx.closed=true;controller.abort();await capacity.finish({p_id:lease,p_body:null,p_status:200});}
  if(mint!==[...groups.keys()].at(-1))await delay(4000);
 }
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const native=globalThis.fetch;installScannerProviderGuard();await runIndependentReference({native,guardedFetch:globalThis.fetch});}
