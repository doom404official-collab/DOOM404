// OFFLINE SOURCE PROPOSAL. No route, flag, provider profile or hosted RPC is enabled.
import {createHash} from 'node:crypto';
import {ScannerDenied} from './scannerRequestContext.mjs';

const plain=x=>!!x&&Object.getPrototypeOf(x)===Object.prototype;
const fail=code=>{throw new ScannerDenied(code);};
export const scanHash=x=>createHash('sha256').update(x).digest('hex');
export const SCAN_LIMITS=Object.freeze({credits:20,throughputRequests:1,pagesPerStratum:2,transactions:20,scannedTransactions:10000,responseBytes:2000000,cursorBytes:2048,deadlineMs:25000});
export const SCAN_METHOD='parsedEventsScan';
export const SCAN_PATH='/v1/parsed-events/scan';
const programs=Object.freeze({direct_spl:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',token_2022:'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'});
const hashes=Object.freeze({direct_spl:'49415ca86e4167c56868587b59eae7b0fe3b9231ba8413b0e8bf9a471f78fdc7',token_2022:'940928b763932e99a37303ca16273034707d105406969886e03bf677c6ddcd77'});
export function scanCanonical(value){
 if(value===null||typeof value==='string'||typeof value==='boolean')return JSON.stringify(value);
 if(typeof value==='number'){if(!Number.isSafeInteger(value))fail('SCAN_INTEGER_REQUIRED');return JSON.stringify(value);}
 if(Array.isArray(value))return '['+value.map(scanCanonical).join(',')+']';
 if(!plain(value))fail('SCAN_PLAIN_BODY_REQUIRED');
 return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+scanCanonical(value[k])).join(',')+'}';
}
function initialBody(stratum){
 const address=Object.hasOwn(programs,stratum)?programs[stratum]:null;
 if(!address)fail('SCAN_STRATUM_INVALID');
 return {address,match:{programs:[{programId:address,discriminators:['0x00','0x14'],scope:'address'}]},time:{gte:1796428800,lt:1796429700},sortOrder:'asc',commitment:'finalized',status:'succeeded',tokenAccounts:'none',returnShape:'transactions',rawTransaction:'jsonParsed',limit:20,budget:{maxScannedTransactions:10000}};
}
export function initialScanOperation(stratum){
 const body=initialBody(stratum),rawBody=scanCanonical(body),bodyHash=scanHash(rawBody);
 if(bodyHash!==hashes[stratum]||Buffer.byteLength(rawBody)!==432)fail('SCAN_FROZEN_BODY_INTEGRITY');
 return Object.freeze({stratum,page:1,rawBody,bodyHash,bodyBytes:432,parent:null});
}
const validHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const validUUID=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
const cursor=x=>typeof x==='string'&&x.length>0&&!x.includes('\u0000')&&Buffer.byteLength(x)<=SCAN_LIMITS.cursorBytes;
/** Parse native REST shape only. Capturing it does not qualify token birth or truth. */
export function validateScanBody(body){
 if(!plain(body)||Object.keys(body).some(k=>!['data','paginationToken','scan'].includes(k))||!Array.isArray(body.data)||body.data.length>20||!plain(body.scan))fail('SCAN_RESPONSE_SCHEMA');
 const s=body.scan;
 if(Object.keys(s).some(k=>!['stoppedOn','scannedTransactions','matchedTransactions','scannedThrough','creditsCharged'].includes(k))||!['windowEnd','limit','budget','deadline'].includes(s.stoppedOn))fail('SCAN_RESPONSE_SCHEMA');
 if(!Number.isSafeInteger(s.scannedTransactions)||s.scannedTransactions<0||s.scannedTransactions>10000||!Number.isSafeInteger(s.matchedTransactions)||s.matchedTransactions!==body.data.length||s.matchedTransactions>s.scannedTransactions||!Number.isSafeInteger(s.creditsCharged)||s.creditsCharged<10||s.creditsCharged>20)fail('SCAN_RESPONSE_COUNTS');
 if(s.scannedThrough!==undefined&&s.scannedThrough!==null&&(!plain(s.scannedThrough)||Object.keys(s.scannedThrough).some(k=>!['slot','blockTime'].includes(k))||!Number.isSafeInteger(s.scannedThrough.slot)||s.scannedThrough.slot<0||s.scannedThrough.blockTime!==null&&!Number.isSafeInteger(s.scannedThrough.blockTime)))fail('SCAN_RESPONSE_PROGRESS');
 const token=body.paginationToken;
 if(s.stoppedOn==='windowEnd'?token!==undefined:!cursor(token))fail('SCAN_CURSOR_STOP_BINDING');
 const signatures=new Set();let nativeReceiptCount=0;
 for(const item of body.data){
  if(!plain(item)||typeof item.signature!=='string'||!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(item.signature)||signatures.has(item.signature))fail('SCAN_RESPONSE_ITEM');
  signatures.add(item.signature);
  const r=item.rawTransaction;
  // Missing/incomplete native evidence stays excluded rather than triggering a refetch.
  if(plain(r)&&Number.isSafeInteger(r.slot)&&r.slot>=0&&Number.isSafeInteger(r.blockTime)&&r.blockTime>=1796428800&&r.blockTime<1796429700&&plain(r.meta)&&r.meta.err===null&&plain(r.transaction)&&Array.isArray(r.transaction.signatures)&&r.transaction.signatures[0]===item.signature&&plain(r.transaction.message)&&Array.isArray(r.transaction.message.accountKeys)&&Array.isArray(r.transaction.message.instructions))nativeReceiptCount++;
 }
 return Object.freeze({cursor:token??null,stoppedOn:s.stoppedOn,scanned:s.scannedTransactions,matched:s.matchedTransactions,creditsCharged:s.creditsCharged,nativeReceiptCount,windowExhausted:s.stoppedOn==='windowEnd',selectionQualified:false,independentTruth:false});
}
export function parseScanRaw(raw){
 if(typeof raw!=='string'||Buffer.byteLength(raw)>SCAN_LIMITS.responseBytes)fail('SCAN_RESPONSE_BYTE_LIMIT');
 let body;try{body=JSON.parse(raw);}catch{fail('SCAN_RESPONSE_JSON');}
 return validateScanBody(body);
}
/** Pure derivation. The separate durable reservation must authenticate this lineage. */
export function continuedScanOperation(stratum,parent,binding){
 const first=initialScanOperation(stratum);
 if(!plain(parent)||!plain(binding)||parent.stratum!==stratum||parent.page!==1||parent.bodyHash!==first.bodyHash||parent.outcome!=='ACCEPTED'||parent.accounting!=='CONFIRMED'||!validUUID(parent.attemptId)||!validHash(parent.responseHash)||typeof parent.rawResponseBase64!=='string'||!['policyId','principalId','candidateSha','deploymentId'].every(k=>parent[k]===binding[k]))fail('SCAN_PARENT_BINDING');
 const bytes=Buffer.from(parent.rawResponseBase64,'base64');
 if(bytes.toString('base64')!==parent.rawResponseBase64||bytes.length>SCAN_LIMITS.responseBytes||scanHash(bytes)!==parent.responseHash)fail('SCAN_PARENT_RESPONSE_INTEGRITY');
 let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{fail('SCAN_RESPONSE_UTF8');}
 const response=parseScanRaw(raw);
 if(!cursor(response.cursor)||response.windowExhausted)fail('SCAN_CONTINUATION_UNAVAILABLE');
 const rawBody=scanCanonical({...initialBody(stratum),paginationToken:response.cursor});
 return Object.freeze({stratum,page:2,rawBody,bodyHash:scanHash(rawBody),bodyBytes:Buffer.byteLength(rawBody),parent:Object.freeze({attemptId:parent.attemptId,responseHash:parent.responseHash,responseBytes:bytes.length,cursor:response.cursor,initialBodyHash:first.bodyHash})});
}
/** Reuse only the key and exact primary origin of the existing configured Helius URL. */
export function configuredScanEndpoint(env){
 let base;try{base=new URL(env.HELIUS_RPC_URL);}catch{fail('SCAN_PROVIDER_CONFIGURATION');}
 if(base.protocol!=='https:'||base.hostname!=='mainnet.helius-rpc.com'||base.port||base.username||base.password||base.hash||base.pathname!=='/'||[...base.searchParams.keys()].length!==1||base.searchParams.getAll('api-key').length!==1||!base.searchParams.get('api-key'))fail('SCAN_PROVIDER_CONFIGURATION');
 base.pathname=SCAN_PATH;return base.href;
}
// Fixed immutable shared provenance survives independent route bundles, like
// installed provider-guard ownership. Only boolean matching is exposed; URLs,
// keys, request bodies and the underlying WeakMap are never returned.
const scopeKey=Symbol.for('doom404.scanner.scan-capacity-scope.v1');
const scopeVersion='frozen-spl-token2022-scan-atomic-request-expiry-v3';
function scopeRegistry(create=false){
 const d=Object.getOwnPropertyDescriptor(globalThis,scopeKey);
 if(d){if(d.writable!==false||d.configurable!==false||!Object.isFrozen(d.value)||d.value.version!==scopeVersion||typeof d.value.register!=='function'||typeof d.value.matches!=='function'||typeof d.value.createDebit!=='function')fail('SCAN_SCOPE_OWNERSHIP_INVALID');return d.value;}
 if(!create)return null;
 const scopes=new WeakMap(),debits=new WeakMap();
 const validOperation=op=>{
  if(!op||typeof op.rawBody!=='string'||scanHash(op.rawBody)!==op.bodyHash)fail('SCAN_SCOPE_INVALID');
  const first=initialScanOperation(op.stratum);
  if(op.page===1?op.rawBody!==first.rawBody:op.page!==2||!op.parent||!cursor(op.parent.cursor)||scanCanonical({...JSON.parse(first.rawBody),paginationToken:op.parent.cursor})!==op.rawBody)fail('SCAN_SCOPE_INVALID');
 };
 const registry=Object.freeze({version:scopeVersion,
  createDebit:({parent,operation,binding,env,onReserved,onInvocation,onAdmitted})=>{
   if(parent?.closed||parent?.store?.capacityMode!=='provider'||typeof parent?.store?.scanReserveAndDebit!=='function'||!validUUID(parent.lease)||!validUUID(binding?.policyId)||!validUUID(binding?.principalId))fail('SCAN_ATOMIC_STORE_REQUIRED');
   const requestDeadlineAt=binding.requestDeadlineAt;
   if(!Number.isSafeInteger(parent.requestDeadlineAt)||!Number.isSafeInteger(requestDeadlineAt)||requestDeadlineAt>parent.requestDeadlineAt||requestDeadlineAt>Date.now()+SCAN_LIMITS.deadlineMs||requestDeadlineAt<=Date.now())fail('SCAN_REQUEST_DEADLINE');
   if(typeof binding.expiresAt!=='string'||!Number.isFinite(Date.parse(binding.expiresAt))||Date.parse(binding.expiresAt)<=Date.now())fail('SCAN_AUTHORIZATION_EXPIRED');
   validOperation(operation);
   const expected=Object.freeze(structuredClone(operation)),identity=Object.freeze({...binding}),lease=parent.lease,store=parent.store,atomic=store.scanReserveAndDebit,href=configuredScanEndpoint(env);let calls=0,effectiveExpiry=Date.parse(identity.expiresAt);
   const debit=async charge=>{
    onInvocation?.(++calls);
    if(calls!==1||charge.p_id!==lease||charge.p_kind!=='rpc'||charge.p_provider!=='helius'||charge.p_calls!==1||JSON.stringify(charge.p_methods)!==JSON.stringify([{method:SCAN_METHOD,calls:1}]))fail('SCAN_DEBIT_BINDING');
    let timer,raw;
    try{raw=await Promise.race([atomic.call(store,lease,{...identity,...expected}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new ScannerDenied('SCAN_STORE_OUTCOME_UNKNOWN')),4000);})]);}finally{clearTimeout(timer);}
    const r=raw&&Object.freeze({...raw});onReserved?.(r);
    if(r?.status!=='RESERVED')fail('SCAN_RESERVATION_UNAVAILABLE');
    const expires=typeof r.expiresAt==='string'?Date.parse(r.expiresAt):NaN;
    if(r.accounting!=='CONFIRMED'||r.permanentAttempt!==true||!validUUID(r.attemptId)||!validUUID(r.owner)||!String(r.debitId??'').match(/^[1-9][0-9]*$/)||r.admissionLease!==lease||r.bodyHash!==expected.bodyHash||r.policyId!==identity.policyId||r.principalId!==identity.principalId||r.page!==expected.page||r.stratum!==expected.stratum||!Number.isFinite(expires)||expires>Date.parse(identity.expiresAt)||String(r.billingUnits)!=='20'||String(r.throughputUnits)!=='1'||r.billingUnit!=='helius_credits'||r.rateGroup!=='das')fail('SCAN_RESERVATION_BINDING');
    if(expires<=Date.now())fail('SCAN_AUTHORIZATION_EXPIRED');effectiveExpiry=expires;onAdmitted?.(r);
    return {status:'ADMITTED',billingUnits:'20',throughputUnits:'1'};
   };
   debits.set(debit,Object.freeze({href,rawBody:expected.rawBody,bodyHash:expected.bodyHash,lease,deadline:()=>Math.min(effectiveExpiry,requestDeadlineAt)}));return debit;
  },
  register:(ctx,s)=>{
   const owned=ctx?.store&&debits.get(ctx.store.debit);
   if(!owned||ctx.lease!==owned.lease||s.href!==owned.href||s.rawBody!==owned.rawBody||s.bodyHash!==owned.bodyHash)fail('SCAN_ATOMIC_DEBIT_SCOPE_REQUIRED');
   scopes.set(ctx,Object.freeze({...owned,debit:ctx.store.debit,store:ctx.store}));
  },
  matches:(ctx,href,rawBody,bodyHash)=>{const s=scopes.get(ctx);return !!s&&s.deadline()>Date.now()&&s.href===href&&s.rawBody===rawBody&&s.bodyHash===bodyHash&&s.lease===ctx.lease&&s.store===ctx.store&&s.debit===ctx.store.debit;}
 });
 Object.defineProperty(globalThis,scopeKey,{value:registry,writable:false,configurable:false});return registry;
}
/** Immutable factory creates the debit closure itself: no caller-supplied generic
 * debit can be registered. Missing atomic store methods fail before transport. */
export function createScanAdmissionDebit(parent,operation,binding,env,{onReserved,onInvocation,onAdmitted}={}){return scopeRegistry(true).createDebit({parent,operation,binding,env,onReserved,onInvocation,onAdmitted});}
export function registerScanCapacityScope(ctx,operation,env){
 if(!ctx||ctx.closed||ctx.store?.capacityMode!=='provider'||typeof operation?.rawBody!=='string'||!validHash(operation.bodyHash)||scanHash(operation.rawBody)!==operation.bodyHash)fail('SCAN_SCOPE_INVALID');
 const expected=initialScanOperation(operation.stratum);
 if(operation.page===1?operation.rawBody!==expected.rawBody:operation.page!==2||!operation.parent||!cursor(operation.parent.cursor)||scanCanonical({...JSON.parse(expected.rawBody),paginationToken:operation.parent.cursor})!==operation.rawBody)fail('SCAN_SCOPE_INVALID');
 scopeRegistry(true).register(ctx,Object.freeze({href:configuredScanEndpoint(env),rawBody:operation.rawBody,bodyHash:operation.bodyHash}));
}
/** Only guardedProviderFetch supplies its actual active context to this classifier. */
export function classifyScopedScan(input,init,{env,scanContext}={}){
 const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);
 if(url.pathname!==SCAN_PATH)return null;
 const registry=scopeRegistry();
 if(!scanContext||scanContext.closed||!registry||url.href!==configuredScanEndpoint(env)||init?.method!=='POST'||init.redirect!=='manual'||typeof init.body!=='string'||!registry.matches(scanContext,url.href,init.body,scanHash(init.body)))fail('SCAN_UNADMITTED_TRANSPORT');
 return {kind:'rpc',provider:'helius',calls:1,methods:[{method:SCAN_METHOD,calls:1}],transportKind:'engineering_scan'};
}
/** Check again after the awaited debit, at the native transport call boundary.
 * Timers may be queued after a cutoff or an observational hook may have changed
 * an init object. Neither permits dispatch of an expired or different request. */
export function assertScanCapacityDispatch(ctx,input,init,env){
 if(!classifyScopedScan(input,init,{env,scanContext:ctx}))fail('SCAN_UNADMITTED_TRANSPORT');
}
export async function readScanResponse(response,signal,deadlineAt=Date.now()+SCAN_LIMITS.deadlineMs){
 const check=()=>{signal?.throwIfAborted();if(!Number.isSafeInteger(deadlineAt)||Date.now()>=deadlineAt)fail('SCAN_REQUEST_DEADLINE');};
 let bytes=Buffer.alloc(0),complete=false;
 const reader=response.body?.getReader();if(!reader)fail('SCAN_RESPONSE_BODY_MISSING');
 const cancel=()=>{void reader.cancel().catch(()=>{});};signal?.addEventListener('abort',cancel,{once:true});
 try{for(;;){check();const part=await reader.read();check();if(part.done){complete=true;break;}const remaining=SCAN_LIMITS.responseBytes-bytes.length;bytes=Buffer.concat([bytes,Buffer.from(part.value.subarray(0,remaining))]);if(part.value.byteLength>remaining){await reader.cancel();return {bytes,complete:false,diagnostic:'SCAN_RESPONSE_BYTE_LIMIT',validated:null};}}}
 catch(e){return {bytes,complete:false,diagnostic:signal?.aborted?'SCAN_ABORTED':e instanceof ScannerDenied&&e.code==='SCAN_REQUEST_DEADLINE'?e.code:'SCAN_BODY_READ_FAILED',validated:null};}
 finally{signal?.removeEventListener('abort',cancel);reader.releaseLock();}
 if(Date.now()>=deadlineAt)return {bytes,complete:false,diagnostic:'SCAN_REQUEST_DEADLINE',validated:null};
 const length=response.headers.get('content-length');
 if(length!==null&&!response.headers.get('content-encoding')&&(!/^[0-9]+$/.test(length)||BigInt(length)!==BigInt(bytes.length)))return {bytes,complete,diagnostic:'SCAN_CONTENT_LENGTH_MISMATCH',validated:null};
 if(response.redirected||response.status>=300&&response.status<400)return {bytes,complete,diagnostic:'SCAN_REDIRECT_REJECTED',validated:null};
 if(response.status!==200)return {bytes,complete,diagnostic:'SCAN_HTTP_ERROR',validated:null};
 if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')||''))return {bytes,complete,diagnostic:'SCAN_CONTENT_TYPE',validated:null};
 let raw;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{return {bytes,complete,diagnostic:'SCAN_RESPONSE_UTF8',validated:null};}
 try{return {bytes,complete,diagnostic:'CAPTURED',validated:parseScanRaw(raw)};}catch(e){return {bytes,complete,diagnostic:e instanceof ScannerDenied?e.code:'SCAN_RESPONSE_INVALID',validated:null};}
}
