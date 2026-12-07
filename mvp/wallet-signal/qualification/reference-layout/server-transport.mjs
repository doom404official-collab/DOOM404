// Disabled source proposal. No list/policy/profile/flag is provisioned here.
import {scannerContext,ScannerDenied} from '../../lib/scannerRequestContext.mjs';
import {hasActiveProviderCapacityGuard} from '../../lib/scannerProviderGuard.mjs';
import {layoutUUID,layoutOperation,configuredLayoutEndpoint,createLayoutAdmissionDebit,registerLayoutCapacityScope,readLayoutResponse,layoutHash,LAYOUT_LIMITS} from '../../lib/engineeringLayoutContract.mjs';
const fail=c=>{throw new ScannerDenied(c);};
const bounded=async f=>{let t;try{return await Promise.race([f(),new Promise((_,reject)=>{t=setTimeout(()=>reject(new ScannerDenied('LAYOUT_STORE_OUTCOME_UNKNOWN')),4000);})]);}finally{clearTimeout(t);}};
export function engineeringLayoutEnabled(env){return env?.VERCEL==='1'&&env.VERCEL_ENV==='preview'&&env.VERCEL_PROJECT_ID==='prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e'&&env.VERCEL_GIT_COMMIT_REF==='integration/glitch-app-main-20261118'&&/^[a-f0-9]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA||'')&&/^dpl_[A-Za-z0-9]{10,100}$/.test(env.VERCEL_DEPLOYMENT_ID||'')&&env.GLITCH_SCANNER_CAPACITY_MODE==='provider'&&env.GLITCH_SCANNER_CAPACITY_CHANNEL==='engineering'&&env.GLITCH_REFERENCE_LAYOUT_ENABLED==='1';}
export function createEngineeringLayoutTransport({env,guardedFetch}={}){
 return async function executeLayout({signal}={}){
  if(!engineeringLayoutEnabled(env))fail('ENGINEERING_LAYOUT_DISABLED');
  const startedAt=Date.now(),parent=scannerContext.getStore();
  if(!parent||parent.closed||parent.denial||parent.controller?.signal.aborted||parent.providerPolicyEnv!==env||!Number.isSafeInteger(parent.requestDeadlineAt)||parent.requestDeadlineAt<=startedAt||parent.store?.capacityMode!=='provider'||!hasActiveProviderCapacityGuard(guardedFetch)||['layoutPlan','layoutReserveAndDebit','layoutComplete'].some(k=>typeof parent.store[k]!=='function'))fail('ENGINEERING_LAYOUT_UNADMITTED');
  const requestDeadlineAt=Math.min(startedAt+LAYOUT_LIMITS.deadlineMs,parent.requestDeadlineAt);
  signal?.throwIfAborted();const endpoint=configuredLayoutEndpoint(env);
  const plan=await bounded(()=>parent.store.layoutPlan(parent.lease));
  if(plan?.status!=='PLANNED')fail('LAYOUT_PLAN_UNAVAILABLE');
  if(!layoutUUID(plan.policyId)||!layoutUUID(plan.principalId)||plan.candidateSha!==env.VERCEL_GIT_COMMIT_SHA||plan.deploymentId!==env.VERCEL_DEPLOYMENT_ID)fail('LAYOUT_PLAN_BINDING');
  const end=typeof plan.expiresAt==='string'?Date.parse(plan.expiresAt):NaN;
  if(!Number.isFinite(end)||end<=Date.now())fail('LAYOUT_AUTHORIZATION_EXPIRED');
  const operation=layoutOperation(plan.rawBody,plan.orderedMintListHash,plan.frozenCaptureLineageHash);
  if(plan.bodyHash!==operation.bodyHash)fail('LAYOUT_PLAN_BODY_BINDING');
  if(Date.now()>=requestDeadlineAt)fail('LAYOUT_REQUEST_DEADLINE');
  const binding={policyId:plan.policyId,principalId:plan.principalId,candidateSha:plan.candidateSha,deploymentId:plan.deploymentId,expiresAt:plan.expiresAt};
  const controller=new AbortController(),combined=AbortSignal.any([parent.controller.signal,controller.signal,AbortSignal.timeout(Math.max(1,Math.min(requestDeadlineAt,end)-Date.now())),signal].filter(Boolean));
  const ctx={...parent,controller,closed:false,denial:null,attempts:parent.attempts||(parent.attempts={rpcHttp:0,rpcCalls:0,market:0,quotes:0,other:0})};
  let reservation=null,guardCalls=0,httpStatus=null,responseComplete=false,bytes=Buffer.alloc(0),validated=null,diagnostic='LAYOUT_TRANSPORT_AMBIGUOUS',outcome='ambiguous',timer;
  ctx.store={...parent.store,debit:createLayoutAdmissionDebit(parent,operation,{...binding,requestDeadlineAt},env,{onReserved:r=>{reservation=r;},onInvocation:n=>{guardCalls=n;},onAdmitted:r=>{timer=setTimeout(()=>controller.abort(new ScannerDenied('LAYOUT_AUTHORIZATION_EXPIRED')),Math.max(1,Math.min(requestDeadlineAt,Date.parse(r.expiresAt))-Date.now()));}})};
  registerLayoutCapacityScope(ctx,operation,env);
  try{
   combined.throwIfAborted();
   const response=await scannerContext.run(ctx,()=>guardedFetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:operation.rawBody,redirect:'manual',cache:'no-store',signal:combined}));
   httpStatus=response.status;const capture=await readLayoutResponse(response,combined,operation,Math.min(requestDeadlineAt,Date.parse(reservation.expiresAt)));
   bytes=capture.bytes;responseComplete=capture.complete;validated=capture.validated;diagnostic=capture.diagnostic;
   outcome=validated?'accepted':responseComplete?'failed':'ambiguous';
  }catch(e){diagnostic=e instanceof ScannerDenied?e.code:combined.aborted?'LAYOUT_ABORTED':'LAYOUT_TRANSPORT_AMBIGUOUS';if(!reservation||reservation.status!=='RESERVED')throw new ScannerDenied(diagnostic);}
  finally{clearTimeout(timer);ctx.closed=true;controller.abort();}
  let durableCompletion='UNKNOWN',settled;
  if(reservation?.attemptId&&reservation?.owner){try{
   settled=await bounded(()=>parent.store.layoutComplete(reservation.attemptId,reservation.owner,{bodyHash:operation.bodyHash,outcome,rawBase64:httpStatus===null?null:bytes.toString('base64'),httpStatus,responseComplete,diagnostic}));
   if(settled?.status!==(outcome==='accepted'?'ACCEPTED':outcome==='failed'?'FAILED':'AMBIGUOUS')||settled.bodyHash!==operation.bodyHash||String(settled.debitId)!==String(reservation.debitId)||settled.rawHash!==(httpStatus===null?null:layoutHash(bytes)))fail('LAYOUT_COMPLETION_BINDING');
   durableCompletion='CONFIRMED';
  }catch{/* Permanent consumption remains; no unknown-completion retry. */}}
  return Object.freeze({kind:'targeted_discovery_layout',sourceSha:env.VERCEL_GIT_COMMIT_SHA,...binding,expiresAt:reservation.expiresAt??null,plannedExpiresAt:binding.expiresAt,bodyHash:operation.bodyHash,bodyBytes:operation.bodyBytes,orderedMintListHash:operation.orderedMintListHash,frozenCaptureLineageHash:operation.frozenCaptureLineageHash,mintCount:operation.mintCount,request:JSON.parse(operation.rawBody),attemptId:reservation.attemptId,debitId:reservation.debitId,status:durableCompletion==='CONFIRMED'?settled.status:'PERSISTENCE_UNKNOWN',durableCompletion,diagnostic,httpStatus,responseComplete,rawBase64:httpStatus===null?null:bytes.toString('base64'),responseHash:httpStatus===null?null:layoutHash(bytes),layout:validated,maximumReservedCU:20,maximumReservedThroughput:20,unusedReserveRecycled:false,guardInvocations:guardCalls,primaryOriginVerified:false,positiveFungibilityVerified:false,selectionQualified:false,independentAccuracyTruth:false,creatorIdentityVerified:false,controlVerified:false});
 };
}
