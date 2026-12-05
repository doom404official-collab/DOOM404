// Existing engineering endpoint extension; disabled unless BOTH deployment flag
// and owner-approved SQL singleton permit it. No native/default provider fetch.
import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import {scannerContext,ScannerDenied} from '../../lib/scannerRequestContext.mjs';
import {hasActiveProviderCapacityGuard} from '../../lib/scannerProviderGuard.mjs';
import {engineeringReferenceEnabled} from '../../lib/engineeringReferenceDownload.mjs';
import {prepareFrozenFrame,replayPages,LIMITS} from './offline.mjs';
export const SELECTED_FRAME='dc04e6d74b6e4c78a1cfea269cb65b62a1b128239c63e3bccceb4790fa02506f';
const rawFrame='[{"method":"getProgramAccounts","params":["TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",{"encoding":"base64","commitment":"finalized","withContext":true,"dataSlice":{"offset":0,"length":0},"filters":[{"dataSize":202},{"memcmp":{"offset":45,"bytes":"2"}},{"memcmp":{"offset":0,"bytes":"VtB5Wyk"}},{"memcmp":{"offset":165,"bytes":"2"}}]}],"provider":"alchemy"}]';
const frame=prepareFrozenFrame(rawFrame),hash=x=>createHash('sha256').update(x).digest('hex');
const fail=code=>{throw new ScannerDenied(code);};
const stable=x=>JSON.stringify(x,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b))):value);
const same=(a,b)=>stable(a)===stable(b);
function requestFor(id,cursor){return {jsonrpc:'2.0',id,method:'getProgramAccountsV2',params:[frame.operation.params[0],{...frame.operation.params[1],limit:LIMITS.pageSize,...(cursor===null?{}:{paginationKey:cursor})}]};}
function priorRecords(plan){
 if(!Array.isArray(plan.priorPages)||plan.priorPages.length!==plan.page-1)fail('REFERENCE_CONTINUATION_INVALID');
 let cursor=null;const records=[];
 for(const [i,p] of plan.priorPages.entries()){
  const request=requestFor(i+1,cursor);if(!same(request,p.request))fail('REFERENCE_CONTINUATION_INVALID');
  records.push({request,raw:p.raw,sha256:p.sha256});replayPages(frame,records);cursor=JSON.parse(p.raw).result.value.paginationKey;
 }
 return {records,cursor};
}
export function referenceV2DeploymentEnabled(env){return engineeringReferenceEnabled(env)&&env.GLITCH_REFERENCE_V2_ENABLED==='1';}
export function createV2ReferenceTransport({env,guardedFetch}={}){
 // The caller is server bootstrap, never HTTP input. Ownership rejects arbitrary
 // injected or native provider transports and prevents nested/double debit.
 return async function executePage({continuation=false,signal}={}){
  if(!referenceV2DeploymentEnabled(env))fail('ENGINEERING_REFERENCE_V2_DISABLED');
  const parent=scannerContext.getStore();
  if(!parent||parent.closed||parent.denial||parent.controller?.signal.aborted||parent.providerPolicyEnv!==env||parent.store?.capacityMode!=='provider'||!hasActiveProviderCapacityGuard(guardedFetch)||['referenceV2Plan','referenceV2Reserve','referenceV2Complete'].some(k=>typeof parent.store[k]!=='function'))fail('ENGINEERING_REFERENCE_V2_UNADMITTED');
  let endpoint;try{endpoint=new URL(env.ALCHEMY_RPC_URL||env.ALCHEMY_SOLANA_ARCHIVE_RPC_URL);}catch{fail('REFERENCE_PROVIDER_NOT_CONFIGURED');}
  if(endpoint.protocol!=='https:'||endpoint.hostname!=='solana-mainnet.g.alchemy.com'||endpoint.port||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||!/^\/v2\/[^/]+\/?$/.test(endpoint.pathname))fail('REFERENCE_PROVIDER_NOT_CONFIGURED');
  if(typeof continuation!=='boolean')fail('REFERENCE_CONTINUATION_INVALID');
  const plan=await parent.store.referenceV2Plan(parent.lease);
  if(plan?.status!=='PLANNED')fail(plan?.status||'REFERENCE_PLAN_UNAVAILABLE');
  if(plan.frameHash!==SELECTED_FRAME||![1,2].includes(plan.page))fail('REFERENCE_FRAME_BINDING');
  if(plan.page===2&&!continuation||plan.page===1&&continuation)fail('REFERENCE_EXPLICIT_CONTINUATION_REQUIRED');
  const prior=priorRecords(plan),request=requestFor(plan.page,prior.cursor);
  if(!same(request,plan.request))fail('REFERENCE_REQUEST_BINDING');
  const controller=new AbortController(),combined=AbortSignal.any([parent.controller.signal,controller.signal,AbortSignal.timeout(25000),signal].filter(Boolean));
  const ctx={...parent,controller,closed:false,denial:null,attempts:parent.attempts||(parent.attempts={rpcHttp:0,rpcCalls:0,market:0,quotes:0,other:0})};
  let reservation,dispatches=0,bytes=Buffer.alloc(0),complete=false,httpStatus=null,diagnostic='REFERENCE_TRANSPORT_AMBIGUOUS',outcome='ambiguous',validated=null;
  ctx.store={...parent.store,debit:async charge=>{
   if(dispatches++!==0||!same(charge,{p_id:parent.lease,p_kind:'rpc',p_provider:'alchemy',p_calls:1,p_methods:[{method:'getProgramAccountsV2',calls:1}]}))fail('REFERENCE_DEBIT_BINDING');
   reservation=await parent.store.referenceV2Reserve(parent.lease,request);
   if(reservation?.status!=='RESERVED'){
    const denial=new ScannerDenied(reservation?.status||'REFERENCE_RESERVATION_UNAVAILABLE');ctx.denial=denial;controller.abort(denial);throw denial;
   }
   if(!same(reservation.request,request)||reservation.page!==plan.page||reservation.billingCU!==20||typeof reservation.attemptId!=='string'||!reservation.debitId)fail('REFERENCE_RESERVATION_BINDING');
   return {status:'ADMITTED',billingUnits:'20',throughputUnits:'20'};
  }};
  try{
   combined.throwIfAborted();
   const response=await scannerContext.run(ctx,()=>guardedFetch(endpoint.href,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(request),redirect:'manual',signal:combined,cache:'no-store'}));
   httpStatus=response.status;outcome='failed';diagnostic=httpStatus>=300&&httpStatus<400?'REFERENCE_REDIRECT_REJECTED':httpStatus!==200?'REFERENCE_HTTP_ERROR':'REFERENCE_INVALID_RESPONSE';
   const reader=response.body?.getReader();if(!reader)throw Error('REFERENCE_BODY_MISSING');
   const cancel=()=>{void reader.cancel().catch(()=>{});};combined.addEventListener('abort',cancel,{once:true});
   try{for(;;){combined.throwIfAborted();const part=await reader.read();combined.throwIfAborted();if(part.done){complete=true;break;}const remaining=LIMITS.bytes-bytes.length;bytes=Buffer.concat([bytes,Buffer.from(part.value.subarray(0,remaining))]);if(part.value.byteLength>remaining){diagnostic='REFERENCE_RESPONSE_BYTE_LIMIT';await reader.cancel();throw Error(diagnostic);}}}finally{combined.removeEventListener('abort',cancel);reader.releaseLock();}
   const declared=response.headers.get('content-length');if(declared!==null&&!response.headers.get('content-encoding')&&(!/^[0-9]+$/.test(declared)||BigInt(declared)!==BigInt(bytes.length))){diagnostic='REFERENCE_INVALID_RESPONSE';throw Error(diagnostic);}
   if(httpStatus!==200)throw Error(diagnostic);
   let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{diagnostic='REFERENCE_INVALID_UTF8';throw Error(diagnostic);}
   let body;try{body=JSON.parse(raw);}catch{throw Error(diagnostic);}
   if(body?.error){diagnostic='REFERENCE_RPC_ERROR';throw Error(diagnostic);}
   validated=replayPages(frame,[...prior.records,{request,raw,sha256:hash(bytes)}]);diagnostic='CAPTURED';outcome='accepted';
  }catch(error){
   if(!reservation||reservation.status!=='RESERVED')throw error;
   if(combined.aborted&&!complete){diagnostic='REFERENCE_ABORTED';outcome='ambiguous';}
  }finally{ctx.closed=true;controller.abort();}
  // Completion uses the existing private quota transport's independent finite
  // deadline, preserving evidence even after the provider/request deadline.
  let persistence='UNKNOWN',settled;
  try{
   settled=await parent.store.referenceV2Complete(reservation.attemptId,{rawBase64:httpStatus===null?null:bytes.toString('base64'),outcome,httpStatus,responseComplete:complete,diagnostic});
   if(settled?.rawSha256!==(httpStatus===null?null:hash(bytes))||String(settled.debitId)!==String(reservation.debitId))fail('REFERENCE_COMPLETION_BINDING');
   if(settled.status!==(outcome==='accepted'?'ACCEPTED':outcome==='ambiguous'?'AMBIGUOUS':'FAILED'))fail('REFERENCE_COMPLETION_BINDING');persistence='CONFIRMED';
  }catch{/* Unknown committed mutation is never retried. The attempt stays fail-closed. */}
  return Object.freeze({kind:'independent_reference_v2_page',frameHash:SELECTED_FRAME,sourceSha:env.VERCEL_GIT_COMMIT_SHA,deploymentId:env.VERCEL_DEPLOYMENT_ID,attemptId:reservation.attemptId,debitId:reservation.debitId,page:plan.page,status:persistence==='CONFIRMED'?settled.status:'PERSISTENCE_UNKNOWN',diagnostic,durableCompletion:persistence,request,httpStatus,responseComplete:complete,rawBase64:httpStatus===null?null:bytes.toString('base64'),sha256:httpStatus===null?null:hash(bytes),priorPageSha256:prior.records.map(p=>p.sha256),observationSlots:validated?.pages.map(p=>p.slot)||[],paginationExhausted:validated?.paginationExhausted??false,discoveryStatus:'INCOMPLETE_UNQUALIFIED',snapshotVerified:false,accountLayoutVerified:false,selectionQualified:false,creatorIdentityVerified:false,controlVerified:false,billingCU:20,guardInvocations:1,providerResponseObserved:httpStatus!==null});
 };
}
export async function createEngineeringV2ReferenceDownload({env,guardedFetch,signal,continuation=false}={}){
 const artifact=await createV2ReferenceTransport({env,guardedFetch})({signal,continuation});
 const bytes=Buffer.from(JSON.stringify(artifact)),digest=hash(bytes);
 return new Response(bytes,{status:artifact.status==='ACCEPTED'?200:503,headers:{'content-type':'application/octet-stream','content-disposition':'attachment; filename="glitch-v2-reference-'+digest.slice(0,20)+'.json"','content-length':String(bytes.length),'cache-control':'no-store','x-content-type-options':'nosniff','x-glitch-reference-sha256':digest}});
}

export function engineeringV2ReferenceForm(mint,{env}={}){
 if(!referenceV2DeploymentEnabled(env))fail('ENGINEERING_REFERENCE_V2_DISABLED');
 const ctx=scannerContext.getStore();if(!ctx||ctx.closed||ctx.denial||ctx.controller?.signal.aborted||ctx.providerPolicyEnv!==env||ctx.store?.capacityMode!=='provider')fail('ENGINEERING_REFERENCE_V2_UNADMITTED');
 try{if(typeof mint!=='string'||new PublicKey(mint).toBase58()!==mint)throw Error();}catch{fail('INVALID_REFERENCE_MINT');}
 const fields='<input type="hidden" name="mint" value="'+mint+'"><input type="hidden" name="reference" value="download-v2">';
 return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><title>GLITCH bounded V2 engineering reference</title><body><h1>Bounded V2 reference discovery</h1><p>Fixed original Token-2022 frame. At most two requests and40CU total. Each download attempts one page only; failed or ambiguous delivery cannot be retried. Pagination never establishes a consistent historical snapshot, creator identity or scoring coverage.</p><form method="get">'+fields+'<button type="submit">Download initial page</button></form><form method="get">'+fields+'<input type="hidden" name="continuation" value="1"><button type="submit">Download explicit continuation</button></form></body></html>',{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",'x-content-type-options':'nosniff'}});
}
