import {recoverReceiptBodies} from '../../../lib/receiptBodyOperation.mjs';
import {providerBindingEnabled,providerBindingOperation,providerBindingResponse} from '../../../lib/providerBindingAttestation.mjs';
import {investigationProviderEndpoints} from '../../../lib/providerEndpointSelection.mjs';
import {withHistoricalSchedulerSource} from '../../../lib/historicalSchedulerSourceGate.mjs';
import {githubHistoricalQualification,assertGithubQualificationOperation} from '../../../lib/githubHistoricalQualification.mjs';
import {scannerContext} from '../../../lib/scannerRequestContext.mjs';
import {historicalWorkerAccess} from '../../../lib/historicalWorkerAccess.mjs';
import {recordContinuation,continuationDecision,receiptCursor} from '../../../lib/progressiveContinuation.mjs';
import {postgresJsonbTextBytes} from '../../../lib/restoredArchiveProjection.mjs';
import {createIntelligenceVault} from '../../../lib/intelligenceVault.mjs';
import {readDashboardEvidence} from '../../../lib/dashboardEvidenceBridge.mjs';
import {withScannerAdmission} from '../../../lib/scannerAdmission.mjs';
import {createScannerScopedFetch} from '../../../lib/scannerProviderGuard.mjs';
import {projectMintCreation} from '../../../lib/genericMintOriginFacts.mjs';
import {createTokenInvestigationStore,publicInvestigation,publicTokenObservation} from '../../../lib/tokenInvestigationStore.mjs';
import {investigateToken} from '../../../lib/boundedTokenInvestigation.mjs';
import {readInvestigationRpc} from '../../../lib/investigationRpcTransport.mjs';
import {engineeringReferenceEnabled,engineeringReferenceForm,createEngineeringReferenceDownload} from '../../../lib/engineeringReferenceDownload.mjs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function GET(request){
 if(new URL(request.url).searchParams.has('providerBinding'))return new Response(null,{status:404});
 return withScannerAdmission(request,async request=>executeInvestigation(request),'token-investigation');
}
async function executeInvestigation(request,workerMint=null,githubQualification=null){
  const u=new URL(request.url),mint=workerMint??u.searchParams.get('mint');
  // A file transport for offline independent review, within this route's existing
  // authenticated engineering lease/debit policy. No observation/archive writes.
  if(!workerMint&&u.searchParams.has('reference')){
   if(!engineeringReferenceEnabled(process.env))return new Response(null,{status:404});
   if(u.searchParams.get('reference')==='download-layout-v1'){
    if(process.env.GLITCH_REFERENCE_LAYOUT_ENABLED!=='1')return new Response(null,{status:404});
    const {createEngineeringLayoutDownload}=await import('../../../qualification/reference-layout/download.mjs');
    return createEngineeringLayoutDownload({request,env:process.env,guardedFetch:createScannerScopedFetch({signal:request.signal}),signal:request.signal});
   }
   if(u.searchParams.get('reference')==='download-scan-v1'){
    if(process.env.GLITCH_REFERENCE_SCAN_ENABLED!=='1')return new Response(null,{status:404});
    const {createEngineeringScanDownload}=await import('../../../qualification/reference-scan/download.mjs');
    return createEngineeringScanDownload({request,env:process.env,guardedFetch:createScannerScopedFetch({signal:request.signal}),signal:request.signal});
   }
   if(u.searchParams.get('reference')==='form-v2'){
    if(process.env.GLITCH_REFERENCE_V2_ENABLED!=='1')return new Response(null,{status:404});
    if([...u.searchParams.keys()].some(k=>!['mint','reference','x-vercel-protection-bypass','x-vercel-set-bypass-cookie','_vercel_share'].includes(k))||u.searchParams.getAll('mint').length!==1||u.searchParams.getAll('reference').length!==1)return Response.json({error:'INVALID_REFERENCE_REQUEST'},{status:400});
    const {engineeringV2ReferenceForm}=await import('../../../qualification/reference-v2/server-transport.mjs');
    return engineeringV2ReferenceForm(mint,{env:process.env});
   }
   if(u.searchParams.get('reference')==='download-v2'){
    if(process.env.GLITCH_REFERENCE_V2_ENABLED!=='1')return new Response(null,{status:404});
    const allowed=new Set(['mint','reference','continuation','x-vercel-protection-bypass','x-vercel-set-bypass-cookie','_vercel_share']);
    if(request.headers.get('sec-fetch-site')!=='same-origin'||[...u.searchParams.keys()].some(k=>!allowed.has(k))||['mint','reference','continuation'].some(k=>u.searchParams.getAll(k).length>1)||u.searchParams.has('continuation')&&u.searchParams.get('continuation')!=='1')return Response.json({error:'INVALID_REFERENCE_REQUEST'},{status:400});
    const {createEngineeringV2ReferenceDownload}=await import('../../../qualification/reference-v2/server-transport.mjs');
    return createEngineeringV2ReferenceDownload({env:process.env,guardedFetch:createScannerScopedFetch({signal:request.signal}),signal:request.signal,continuation:u.searchParams.get('continuation')==='1'});
   }
   if(u.searchParams.get('reference')==='form-v1')return engineeringReferenceForm(mint);
   if(u.searchParams.get('reference')!=='download-v1'||request.headers.get('sec-fetch-site')!=='same-origin')return Response.json({error:'INVALID_REFERENCE_REQUEST'},{status:400});
   let operations;try{operations=JSON.parse(u.searchParams.get('operations')||'');}catch{return Response.json({error:'INVALID_REFERENCE_OPERATIONS'},{status:400});}
   return createEngineeringReferenceDownload({operations,mint,signal:request.signal});
  }
  const responseFor=async observation=>{
   const visible=publicTokenObservation(observation);
   // Both reads follow the commit or verified cache hit. The dashboard
   // obtains its investigation object by reference. Project only after the
   // archive has finished, including when the read failed.
   const restoring=(async()=>{if(store.genericOriginArchiveEnabled){try{const restored=await store.restoreMintOriginEvidence(mint,visible.tokenOriginEvidence,{signal:request.signal,cacheProvenance:observation.transactionCacheProvenance||{}});visible.tokenOriginEvidence=restored.evidence;visible.mintCreation=projectMintCreation(observation,restored);visible.genericOriginArchiveStatus={status:restored.status,historyComplete:false};}catch{visible.genericOriginArchiveStatus={status:'archive_read_unavailable',historyComplete:false};}}})();
   if(u.searchParams.get('dashboard')==='1'){
    const dashboard=readDashboardEvidence({mint,url:process.env.SUPABASE_URL,key:process.env.SUPABASE_SERVICE_ROLE_KEY,committedInvestigation:visible,afterRestore:restoring});
    // Independent historical observations never become creator or risk inputs.
    const history=!workerMint&&process.env.VERCEL_ENV==='preview'&&store.allocationHistory?
     store.allocationHistory(mint,{signal:AbortSignal.any([request.signal,AbortSignal.timeout(1200)].filter(Boolean))}).catch(()=>null):null;
    const [,evidence,allocation]=await Promise.all([restoring,dashboard.catch(()=>null),history]);
    if(allocation)visible.allocationHistory=allocation;
    if(evidence)return {...visible,dashboardEvidence:evidence};
   }else await restoring;
   return visible;
  };
  const store=createTokenInvestigationStore();
  if(!workerMint&&u.searchParams.get('run')!=='1'){const row=await store.read(mint);return Response.json(row?.status==='complete'&&Date.parse(row.expires_at)>Date.now()?{mint,...await responseFor(row.observation)}:{mint,...publicInvestigation(row)});}
  const previous=await store.read(mint);
  // A foreground refresh must never overwrite the signature queue or consume
  // its independent worker budget. Show only the existing partial observation.
  if(!workerMint&&process.env.SCANNER_PROGRESSIVE_CONTINUATION_ENABLED==='1'&&
     previous?.observation?.mint===mint&&receiptCursor(previous.observation)){
   return Response.json({...await responseFor(previous.observation),cached:true},{headers:{'Cache-Control':'no-store'}});
  }
  // A selected qualification row may have changed before this second read.
  // Stop before expiry/claim/provider work; never turn exhaustion into a refresh.
  if((workerMint||githubQualification)&&!continuationDecision(previous).eligible)throw Error('QUALIFICATION_ELIGIBILITY_CHANGED');
  let targets;
  if(githubQualification?.cron){
   const cursor=receiptCursor(previous.observation);
   if(!cursor||mint!==githubQualification.policy.mints[0])throw Error('S1_QUEUE_CHANGED');
   targets=JSON.parse(cursor)[2].slice(0,8).map(i=>previous.observation.receiptConflictDiagnostics[i].signature);
  }
  await store.expirePriorRevision(mint,previous);
  await store.expireForContinuation(mint,previous);
  const claim=await store.claim(mint);
  if(claim.status==='cached')return Response.json({...await responseFor(claim.observation),cached:true});
  if(claim.status!=='claimed')return Response.json({mint,status:claim.status},{status:202});
  const {primary:endpoint,secondary}=investigationProviderEndpoints(process.env);
  const investigationDeadline=githubQualification?Math.min(34000,Math.max(0,Date.parse(githubQualification.policy.expiresUTC)-Date.now())):34000;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),investigationDeadline);let requests=0;
  try{
   let originReceipts=[],originReceiptSources={};
   const archiveResume=store.genericOriginArchiveEnabled?store.restoreMintOriginEvidence(mint,{schemaVersion:1,mint,facts:[],cpiIssuanceFacts:[],diagnostics:[]},{signal:controller.signal,cursor:previous?.observation?.genericOriginArchiveCheckpoint?.cursor}).catch(()=>null):Promise.resolve(null);
   const observation=await investigateToken({mint,scheduled:!!workerMint,foreground:!workerMint&&!githubQualification&&request.method==='GET'&&u.searchParams.get('dashboard')==='1',signal:controller.signal,previousObservation:previous?.observation,loadMintOriginReceipts:store.genericOriginArchiveEnabled?async()=>{const restored=await archiveResume;return {receipts:restored?.receipts||[],quarantinedSignatures:restored?.quarantinedSignatures||[]};}:null,onMintOriginReceipts:store.genericOriginArchiveEnabled?(receipts,{sources}={})=>{originReceipts=receipts;originReceiptSources=sources||{};}:null,loadIndexedCandidates:async mint=>{const row=await createIntelligenceVault({url:process.env.SUPABASE_URL,serviceRoleKey:process.env.SUPABASE_SERVICE_ROLE_KEY}).getAttribution(mint);return row?.status==='INDEXED_UNVERIFIED'&&row.mint===mint?[{creator:row.indexed_creator,createdTimestamp:Date.parse(row.creation_timestamp),source:'existing_indexed_vault_candidate'}]:[];},loadCreatorEvents:(mint,creator)=>store.readCreatorEvents(mint,creator,{signal:controller.signal}),loadIssuanceFacts:mint=>store.readIssuanceFacts(mint,{signal:controller.signal}),loadMaterialTargets:(mint,creator)=>store.readMaterialTargets(mint,creator,{signal:controller.signal}),loadMaterialRecipientEvents:(mint,target)=>store.readMaterialRecipientEvents(mint,target,{signal:controller.signal}),providerName:new URL(endpoint).hostname.includes('alchemy')?'alchemy':new URL(endpoint).hostname.includes('helius')?'helius':'configured_rpc',alternateProviderName:secondary?'helius':null,rpc:async(method,params,{provider}={})=>{
    controller.signal.throwIfAborted();
    // The durable guard reserves every logical request across all instances
    // and waits only for an actual aggregate burst. No unconditional delay.
    if(++requests>18)throw Error('BOUNDED_REQUEST_LIMIT');
    if(targets&&(requests>16||method!=='getTransaction'||params[1]?.commitment!=='finalized'||
       params[0]!==targets[Math.floor((requests-1)/2)]||provider!==(requests%2?'primary':'secondary')||
       !secondary||!new URL(endpoint).hostname.endsWith('.alchemy.com')||!new URL(secondary).hostname.endsWith('.helius-rpc.com')))throw Error('S1_PROFILE');
    if(githubQualification)assertGithubQualificationOperation(githubQualification,method,params,provider==='secondary'&&secondary?'helius':new URL(endpoint).hostname.includes('alchemy')?'alchemy':new URL(endpoint).hostname.includes('helius')?'helius':'configured_rpc');
    return readInvestigationRpc({endpoint:provider==='secondary'&&secondary?secondary:endpoint,method,params,id:requests,signal:controller.signal,provider});
   }});
   const resumed=await archiveResume;if(resumed?.checkpoint&&postgresJsonbTextBytes({...observation,genericOriginArchiveCheckpoint:resumed.checkpoint})<=262144)observation.genericOriginArchiveCheckpoint=resumed.checkpoint;
   if(process.env.SCANNER_PROGRESSIVE_CONTINUATION_ENABLED==='1'){
    const continuation=recordContinuation(previous?.observation,observation);
    if(continuation&&postgresJsonbTextBytes({...observation,progressiveContinuation:continuation})<=262144)observation.progressiveContinuation=continuation;
   }
   await store.finish(mint,claim.owner,observation,{originReceipts,originReceiptSources});
   return Response.json(await responseFor(observation),{headers:{'Cache-Control':'no-store'}});
  }finally{clearTimeout(timer);controller.abort();}
}

 // Separate authenticated method; same admitted execution and provider guard.
export async function POST(request){
 const env=process.env;
 if(new URL(request.url).searchParams.has('providerBinding')){
  if(!providerBindingEnabled(env))return new Response(null,{status:404});
  if(new URL(request.url).searchParams.get('providerBinding')==='runtime-v1'){
   const {runtimePreflight}=await import('../../../lib/runtimePreflight.mjs');
   return runtimePreflight(request,env);
  }
  if(!providerBindingOperation(request))return Response.json({error:'BINDING_REQUEST_INVALID'},{status:400,headers:{'Cache-Control':'no-store'}});
  const access=historicalWorkerAccess(env,request);
  if(access!==200)return Response.json(access===503?{status:'disabled'}:{error:'Unauthorized'},{status:access,headers:{'Cache-Control':'no-store'}});
  return withScannerAdmission(request,async admitted=>providerBindingResponse(admitted,{env}),'token-investigation');
 }
 const access=historicalWorkerAccess(env,request);
 if(access!==200)return Response.json(access===503?{status:'disabled'}:{error:'Unauthorized'},{status:access});
 let githubQualification;try{githubQualification=githubHistoricalQualification(env,request);}catch{return Response.json({status:'github_qualification_not_authorized'},{status:503});}
 return withHistoricalSchedulerSource(env,request,({bindAdmission}={})=>withScannerAdmission(request,async admitted=>{
  const admissionLeaseId=scannerContext.getStore()?.lease;
  // Persist policy/run/permit -> paid-admission identity before selecting work.
  // A missing, false or uncertain binding cannot enter candidate/provider work.
  if(githubQualification&&(typeof bindAdmission!=='function'||await bindAdmission(admissionLeaseId)!==true))throw Error('GITHUB_ADMISSION_BINDING_UNAVAILABLE');
  const store=createTokenInvestigationStore();
  const qualificationLabels=githubQualification?{qualificationId:githubQualification.policy.authorizationId,policySha256:githubQualification.policySha256,runId:githubQualification.runId,admissionLeaseId}:{};
  if(githubQualification?.cron&&githubQualification.receiptBodies){
   const count=await recoverReceiptBodies({qualification:githubQualification,lease:admissionLeaseId,store,
    endpoints:investigationProviderEndpoints(env),signal:AbortSignal.any([admitted.signal,AbortSignal.timeout(34000)])});
   return Response.json({status:'batch_returned',batchHttpStatus:200,...qualificationLabels,mint:githubQualification.policy.mints[0],count},
    {headers:{'Cache-Control':'no-store'}});
  }
  const candidate=await store.nextProgressiveCandidate({signal:admitted.signal,mints:githubQualification?.policy.mints??null});
  if(!candidate)return Response.json({status:'idle',...qualificationLabels});
  const mint=candidate.mint;
  const response=await executeInvestigation(admitted,mint,githubQualification);
  return Response.json({status:'batch_returned',batchHttpStatus:response.status,...qualificationLabels,...(githubQualification?{mint}: {})},{status:response.status,headers:{'Cache-Control':'no-store'}});
 },'token-investigation',{providerDeadlineAt:githubQualification?Date.parse(githubQualification.policy.expiresUTC):undefined}),{githubQualification});
}
