// OFFLINE, UNWIRED PROPOSAL. The separate atomic SQL and method profile remain
// unapplied; no flag or caller route is enabled. No generic/direct-fetch fallback.
import {scannerContext,ScannerDenied} from '../../lib/scannerRequestContext.mjs';
import {hasActiveProviderCapacityGuard} from '../../lib/scannerProviderGuard.mjs';
import {initialScanOperation,continuedScanOperation,configuredScanEndpoint,registerScanCapacityScope,createScanAdmissionDebit,readScanResponse,scanHash,SCAN_LIMITS} from '../../lib/engineeringScanContract.mjs';
const fail=code=>{throw new ScannerDenied(code);};
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
const boundedStore=async operation=>{let timer;try{return await Promise.race([operation(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new ScannerDenied('SCAN_STORE_OUTCOME_UNKNOWN')),4000);})]);}finally{clearTimeout(timer);}};
export function engineeringScanEnabled(env){return env?.VERCEL==='1'&&env.VERCEL_ENV==='preview'&&env.VERCEL_PROJECT_ID==='prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e'&&env.VERCEL_GIT_COMMIT_REF==='integration/glitch-app-main-20261118'&&/^[a-f0-9]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA||'')&&/^dpl_[A-Za-z0-9]{10,100}$/.test(env.VERCEL_DEPLOYMENT_ID||'')&&env.GLITCH_SCANNER_CAPACITY_MODE==='provider'&&env.GLITCH_SCANNER_CAPACITY_CHANNEL==='engineering'&&env.GLITCH_REFERENCE_SCAN_ENABLED==='1';}
export function createEngineeringScanTransport({env,guardedFetch}={}){
 return async function executeScan({stratum,continuation=false,signal}={}){
  if(!engineeringScanEnabled(env))fail('ENGINEERING_SCAN_DISABLED');
  const startedAt=Date.now(),parent=scannerContext.getStore();
  if(!parent||parent.closed||parent.denial||parent.controller?.signal.aborted||parent.providerPolicyEnv!==env||!Number.isSafeInteger(parent.requestDeadlineAt)||parent.requestDeadlineAt<=startedAt||parent.store?.capacityMode!=='provider'||!hasActiveProviderCapacityGuard(guardedFetch)||['scanPlan','scanReserveAndDebit','scanComplete'].some(k=>typeof parent.store[k]!=='function'))fail('ENGINEERING_SCAN_UNADMITTED');
  const requestDeadlineAt=Math.min(startedAt+SCAN_LIMITS.deadlineMs,parent.requestDeadlineAt);
  signal?.throwIfAborted();
  if(typeof continuation!=='boolean')fail('SCAN_CONTINUATION_INVALID');
  const initial=initialScanOperation(stratum);
  const endpoint=configuredScanEndpoint(env);
  // Planning is private authenticated server-store data, never a caller policy.
  const plan=await boundedStore(()=>parent.store.scanPlan(parent.lease,{stratum,continuation}));
  if(plan?.status!=='PLANNED')fail('SCAN_PLAN_UNAVAILABLE');
  if(!uuid(plan.policyId)||!uuid(plan.principalId)||plan.candidateSha!==env.VERCEL_GIT_COMMIT_SHA||plan.deploymentId!==env.VERCEL_DEPLOYMENT_ID||plan.stratum!==stratum||plan.page!==(continuation?2:1))fail('SCAN_PLAN_BINDING');
  const expires=typeof plan.expiresAt==='string'?Date.parse(plan.expiresAt):NaN;
  if(!Number.isFinite(expires)||expires<=Date.now())fail('SCAN_AUTHORIZATION_EXPIRED');
  if(Date.now()>=requestDeadlineAt)fail('SCAN_REQUEST_DEADLINE');
  const binding={policyId:plan.policyId,principalId:plan.principalId,candidateSha:plan.candidateSha,deploymentId:plan.deploymentId,expiresAt:plan.expiresAt};
  const operation=continuation?continuedScanOperation(stratum,plan.parent,binding):initial;
  if(plan.bodyHash!==operation.bodyHash||plan.rawBody!==operation.rawBody)fail('SCAN_PLAN_BODY_BINDING');
  const controller=new AbortController(),combined=AbortSignal.any([parent.controller.signal,controller.signal,AbortSignal.timeout(Math.max(1,Math.min(requestDeadlineAt,expires)-Date.now())),signal].filter(Boolean));
  const ctx={...parent,controller,closed:false,denial:null,attempts:parent.attempts||(parent.attempts={rpcHttp:0,rpcCalls:0,market:0,quotes:0,other:0})};
  let reservation=null,guardCalls=0,httpStatus=null,responseComplete=false,bytes=Buffer.alloc(0),validated=null,diagnostic='SCAN_TRANSPORT_AMBIGUOUS',outcome='ambiguous',authorizationTimer;
  // The immutable shared scope factory creates and attests this exact closure.
  // It always invokes the required atomic store, never an ordinary generic debit.
  ctx.store={...parent.store,debit:createScanAdmissionDebit(parent,operation,{...binding,requestDeadlineAt},env,{onReserved:r=>{reservation=r;},onInvocation:n=>{guardCalls=n;},onAdmitted:r=>{authorizationTimer=setTimeout(()=>controller.abort(new ScannerDenied('SCAN_AUTHORIZATION_EXPIRED')),Math.max(1,Math.min(requestDeadlineAt,Date.parse(r.expiresAt))-Date.now()));}})};
  registerScanCapacityScope(ctx,operation,env);
  try{
   combined.throwIfAborted();
   const response=await scannerContext.run(ctx,()=>guardedFetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:operation.rawBody,redirect:'manual',cache:'no-store',signal:combined}));
   httpStatus=response.status;
   const captured=await readScanResponse(response,combined,Math.min(requestDeadlineAt,Date.parse(reservation.expiresAt)));
   bytes=captured.bytes;responseComplete=captured.complete;validated=captured.validated;diagnostic=captured.diagnostic;
   outcome=validated?'accepted':responseComplete?'failed':'ambiguous';
  }catch(error){
   diagnostic=error instanceof ScannerDenied?error.code:combined.aborted?'SCAN_ABORTED':'SCAN_TRANSPORT_AMBIGUOUS';
   if(!reservation||reservation.status!=='RESERVED')throw new ScannerDenied(diagnostic);
  }finally{clearTimeout(authorizationTimer);ctx.closed=true;controller.abort();}
  let durableCompletion='UNKNOWN',settled;
  if(reservation?.attemptId&&reservation?.owner){
   try{
    settled=await boundedStore(()=>parent.store.scanComplete(reservation.attemptId,reservation.owner,{bodyHash:operation.bodyHash,outcome,rawBase64:httpStatus===null?null:bytes.toString('base64'),rawHash:httpStatus===null?null:scanHash(bytes),httpStatus,responseComplete,diagnostic,cursor:validated?.cursor??null,creditsCharged:validated?.creditsCharged??null}));
    if(settled?.status!==(outcome==='accepted'?'ACCEPTED':outcome==='failed'?'FAILED':'AMBIGUOUS')||settled.bodyHash!==operation.bodyHash||String(settled.debitId)!==String(reservation.debitId)||settled.rawHash!==(httpStatus===null?null:scanHash(bytes)))fail('SCAN_COMPLETION_BINDING');
    durableCompletion='CONFIRMED';
   }catch{/* No retry of an unknown committed completion. */}
  }
  return Object.freeze({kind:'targeted_discovery_scan',sourceSha:env.VERCEL_GIT_COMMIT_SHA,deploymentId:env.VERCEL_DEPLOYMENT_ID,...binding,expiresAt:reservation.expiresAt??null,plannedExpiresAt:binding.expiresAt,stratum,page:operation.page,bodyHash:operation.bodyHash,bodyBytes:operation.bodyBytes,request:JSON.parse(operation.rawBody),parent:operation.parent,attemptId:reservation.attemptId,debitId:reservation.debitId,status:durableCompletion==='CONFIRMED'?settled.status:'PERSISTENCE_UNKNOWN',durableCompletion,diagnostic,httpStatus,responseComplete,rawBase64:httpStatus===null?null:bytes.toString('base64'),responseHash:httpStatus===null?null:scanHash(bytes),scan:validated,maximumReservedCredits:20,unusedReserveRecycled:false,guardInvocations:guardCalls,selectionQualified:false,independentAccuracyTruth:false,creatorIdentityVerified:false,controlVerified:false});
 };
}
