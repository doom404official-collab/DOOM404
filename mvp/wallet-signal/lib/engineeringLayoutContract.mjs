// Source-only disabled proposal. Native leads and the approved ordered mint
// list are deliberately absent; only authenticated private plan data may bind it.
import {createHash} from 'node:crypto';
import {ScannerDenied} from './scannerRequestContext.mjs';
const fail=c=>{throw new ScannerDenied(c);};
const plain=x=>!!x&&Object.getPrototypeOf(x)===Object.prototype;
export const layoutHash=x=>createHash('sha256').update(x).digest('hex');
export const LAYOUT_ID='doom404-targeted-discovery-layout-v1';
export const LAYOUT_LIMITS=Object.freeze({mints:50,responseBytes:2000000,deadlineMs:25000,billingUnits:20,throughputUnits:20});
export const layoutUUID=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
export const layoutValidHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export function layoutCanonical(x){
 if(x===null||typeof x==='string'||typeof x==='boolean')return JSON.stringify(x);
 if(typeof x==='number'){if(!Number.isSafeInteger(x))fail('LAYOUT_INTEGER_REQUIRED');return JSON.stringify(x);}
 if(Array.isArray(x))return '['+x.map(layoutCanonical).join(',')+']';
 if(!plain(x))fail('LAYOUT_PLAIN_BODY_REQUIRED');
 return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+layoutCanonical(x[k])).join(',')+'}';
}
function address(x){
 if(typeof x!=='string'||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x))return false;
 const b58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';let n=0n,bytes=0;
 for(const c of x)n=n*58n+BigInt(b58.indexOf(c));while(n){bytes++;n>>=8n;}
 return bytes+(x.match(/^1*/)?.[0].length||0)===32;
}
export function layoutOperation(rawBody,orderedMintListHash,frozenCaptureLineageHash){
 if(typeof rawBody!=='string'||Buffer.byteLength(rawBody)>4096||!layoutValidHash(orderedMintListHash)||!layoutValidHash(frozenCaptureLineageHash))fail('LAYOUT_PLAN_BODY');
 let b;try{b=JSON.parse(rawBody);}catch{fail('LAYOUT_PLAN_BODY');}
 if(!plain(b)||Object.keys(b).length!==4||b.jsonrpc!=='2.0'||b.id!==LAYOUT_ID||b.method!=='getMultipleAccounts'||!Array.isArray(b.params)||b.params.length!==2)fail('LAYOUT_PLAN_BODY');
 const [mints,options]=b.params;
 if(!Array.isArray(mints)||mints.length<1||mints.length>50||new Set(mints).size!==mints.length||!mints.every(address)||!plain(options)||Object.keys(options).length!==2||options.encoding!=='base64'||options.commitment!=='finalized'||layoutCanonical(b)!==rawBody||layoutHash(layoutCanonical(mints))!==orderedMintListHash)fail('LAYOUT_FROZEN_RECIPE');
 return Object.freeze({rawBody,bodyHash:layoutHash(rawBody),bodyBytes:Buffer.byteLength(rawBody),mintCount:mints.length,orderedMintListHash,frozenCaptureLineageHash});
}
export function configuredLayoutEndpoint(env){
 let u;try{u=new URL(env.ALCHEMY_RPC_URL||env.ALCHEMY_SOLANA_ARCHIVE_RPC_URL);}catch{fail('LAYOUT_PROVIDER_CONFIGURATION');}
 if(u.protocol!=='https:'||u.hostname!=='solana-mainnet.g.alchemy.com'||u.port||u.username||u.password||u.search||u.hash||!/^\/v2\/[^/]+\/?$/.test(u.pathname))fail('LAYOUT_PROVIDER_CONFIGURATION');
 return u.href;
}
/** Response order remains the exact ordered request index. Nulls are retained;
 * this capture proves no primary origin, fungibility, selection or truth. */
export function parseLayoutRaw(raw,operation){
 if(typeof raw!=='string'||Buffer.byteLength(raw)>LAYOUT_LIMITS.responseBytes)fail('LAYOUT_RESPONSE_BYTE_LIMIT');
 let b;try{b=JSON.parse(raw);}catch{fail('LAYOUT_RESPONSE_JSON');}
 if(!plain(b)||Object.keys(b).some(k=>!['jsonrpc','id','result'].includes(k))||b.jsonrpc!=='2.0'||b.id!==LAYOUT_ID||!plain(b.result)||Object.keys(b.result).some(k=>!['context','value'].includes(k))||!plain(b.result.context)||Object.keys(b.result.context).some(k=>!['slot','apiVersion'].includes(k))||!Number.isSafeInteger(b.result.context.slot)||b.result.context.slot<0||b.result.context.apiVersion!==undefined&&(typeof b.result.context.apiVersion!=='string'||b.result.context.apiVersion.length>64)||!Array.isArray(b.result.value)||b.result.value.length!==operation.mintCount)fail('LAYOUT_RESPONSE_SCHEMA');
 let present=0;
 for(const a of b.result.value){
  if(a===null)continue;
  if(!plain(a)||Object.keys(a).some(k=>!['data','executable','lamports','owner','rentEpoch','space'].includes(k))||!Array.isArray(a.data)||a.data.length!==2||a.data[1]!=='base64'||typeof a.data[0]!=='string'||a.data[0].length>2666668||Buffer.from(a.data[0],'base64').toString('base64')!==a.data[0]||!address(a.owner)||typeof a.executable!=='boolean'||!Number.isInteger(a.lamports)||a.lamports<0||a.rentEpoch!==undefined&&(!Number.isInteger(a.rentEpoch)||a.rentEpoch<0)||a.space!==undefined&&(!Number.isSafeInteger(a.space)||a.space<0))fail('LAYOUT_ACCOUNT_SCHEMA');
  present++;
 }
 return Object.freeze({contextSlot:b.result.context.slot,mintCount:operation.mintCount,presentCount:present,nullCount:operation.mintCount-present,orderedMintListHash:operation.orderedMintListHash,primaryOriginVerified:false,positiveFungibilityVerified:false,selectionQualified:false,independentTruth:false});
}
const key=Symbol.for('doom404.scanner.layout-capacity-scope.v1'),version='frozen-mint-layout-atomic-request-expiry-v2';
function registry(create=false){
 const d=Object.getOwnPropertyDescriptor(globalThis,key);
 if(d){if(d.writable!==false||d.configurable!==false||!Object.isFrozen(d.value)||d.value.version!==version||typeof d.value.createDebit!=='function'||typeof d.value.register!=='function'||typeof d.value.match!=='function'||typeof d.value.has!=='function'||typeof d.value.ownsDebit!=='function')fail('LAYOUT_SCOPE_OWNERSHIP_INVALID');return d.value;}
 if(!create)return null;
 const scopes=new WeakMap(),debits=new WeakMap();
 const r=Object.freeze({version,
  createDebit:({parent,operation,binding,env,onReserved,onInvocation,onAdmitted})=>{
   if(parent?.closed||parent?.store?.capacityMode!=='provider'||typeof parent.store.layoutReserveAndDebit!=='function'||!layoutUUID(parent.lease)||!layoutUUID(binding?.policyId)||!layoutUUID(binding.principalId))fail('LAYOUT_ATOMIC_STORE_REQUIRED');
   const expiry=Date.parse(binding.expiresAt),requestDeadlineAt=binding.requestDeadlineAt;
   if(!Number.isSafeInteger(parent.requestDeadlineAt)||!Number.isSafeInteger(requestDeadlineAt)||requestDeadlineAt>parent.requestDeadlineAt||requestDeadlineAt>Date.now()+LAYOUT_LIMITS.deadlineMs||requestDeadlineAt<=Date.now())fail('LAYOUT_REQUEST_DEADLINE');
   if(!Number.isFinite(expiry)||expiry<=Date.now())fail('LAYOUT_AUTHORIZATION_EXPIRED');
   const op=layoutOperation(operation.rawBody,operation.orderedMintListHash,operation.frozenCaptureLineageHash);if(op.bodyHash!==operation.bodyHash)fail('LAYOUT_SCOPE_INVALID');
   const id=Object.freeze({...binding}),lease=parent.lease,store=parent.store,atomic=store.layoutReserveAndDebit,href=configuredLayoutEndpoint(env);let calls=0,effectiveExpiry=expiry;
   const debit=async charge=>{
    onInvocation?.(++calls);
    if(calls!==1||charge.p_id!==lease||charge.p_kind!=='rpc'||charge.p_provider!=='alchemy'||charge.p_calls!==1||JSON.stringify(charge.p_methods)!==JSON.stringify([{method:'getMultipleAccounts',calls:1}]))fail('LAYOUT_DEBIT_BINDING');
    let timer,raw;try{raw=await Promise.race([atomic.call(store,lease,{...id,...op}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(new ScannerDenied('LAYOUT_STORE_OUTCOME_UNKNOWN')),4000);})]);}finally{clearTimeout(timer);}
    const a=raw&&Object.freeze({...raw});onReserved?.(a);
    if(a?.status!=='RESERVED')fail('LAYOUT_RESERVATION_UNAVAILABLE');
    const end=typeof a.expiresAt==='string'?Date.parse(a.expiresAt):NaN;
    if(a.accounting!=='CONFIRMED'||a.permanentAttempt!==true||!layoutUUID(a.attemptId)||!layoutUUID(a.owner)||typeof a.debitId!=='string'||!/^[1-9][0-9]{0,18}$/.test(a.debitId)||a.admissionLease!==lease||a.policyId!==id.policyId||a.principalId!==id.principalId||a.bodyHash!==op.bodyHash||a.orderedMintListHash!==op.orderedMintListHash||a.frozenCaptureLineageHash!==op.frozenCaptureLineageHash||!Number.isFinite(end)||end>expiry||String(a.billingUnits)!=='20'||String(a.throughputUnits)!=='20'||a.billingUnit!=='alchemy_cu'||a.rateGroup!=='rpc')fail('LAYOUT_RESERVATION_BINDING');
    if(end<=Date.now())fail('LAYOUT_AUTHORIZATION_EXPIRED');effectiveExpiry=end;onAdmitted?.(a);
    return {status:'ADMITTED',billingUnits:'20',throughputUnits:'20'};
   };
   debits.set(debit,Object.freeze({href,rawBody:op.rawBody,bodyHash:op.bodyHash,lease,expiry:()=>Math.min(effectiveExpiry,requestDeadlineAt)}));return debit;
  },
  register:(ctx,s)=>{const a=ctx?.store&&debits.get(ctx.store.debit);if(!a||ctx.lease!==a.lease||s.href!==a.href||s.rawBody!==a.rawBody||s.bodyHash!==a.bodyHash)fail('LAYOUT_ATOMIC_DEBIT_SCOPE_REQUIRED');scopes.set(ctx,Object.freeze({...a,store:ctx.store,debit:ctx.store.debit}));},
  has:ctx=>scopes.has(ctx),
  ownsDebit:debit=>debits.has(debit),
  match:(ctx,href,raw,hash)=>{const a=scopes.get(ctx);return !!a&&!ctx.closed&&a.expiry()>Date.now()&&a.href===href&&a.rawBody===raw&&a.bodyHash===hash&&a.lease===ctx.lease&&a.store===ctx.store&&a.debit===ctx.store.debit;}
 });
 Object.defineProperty(globalThis,key,{value:r,writable:false,configurable:false});return r;
}
export function createLayoutAdmissionDebit(parent,operation,binding,env,hooks={}){return registry(true).createDebit({parent,operation,binding,env,...hooks});}
export function registerLayoutCapacityScope(ctx,op,env){registry(true).register(ctx,{href:configuredLayoutEndpoint(env),rawBody:op.rawBody,bodyHash:op.bodyHash});}
export function classifyScopedLayout(input,init,{env,scanContext}={}){
 const r=registry();if(!scanContext||!r)return null;
 if(!r.has(scanContext)){if(r.ownsDebit(scanContext.store?.debit))fail('LAYOUT_ATOMIC_DEBIT_SCOPE_REQUIRED');return null;}
 const href=new URL(typeof input==='string'||input instanceof URL?input:input.url).href;
 if(href!==configuredLayoutEndpoint(env)||init?.method!=='POST'||init.redirect!=='manual'||typeof init.body!=='string'||!r.match(scanContext,href,init.body,layoutHash(init.body)))fail('LAYOUT_UNADMITTED_TRANSPORT');
 return {kind:'rpc',provider:'alchemy',calls:1,methods:[{method:'getMultipleAccounts',calls:1}],transportKind:'engineering_layout'};
}
export function assertLayoutCapacityDispatch(ctx,input,init,env){if(!classifyScopedLayout(input,init,{env,scanContext:ctx}))fail('LAYOUT_UNADMITTED_TRANSPORT');}
export async function readLayoutResponse(response,signal,op,deadlineAt=Date.now()+LAYOUT_LIMITS.deadlineMs){
 const check=()=>{signal?.throwIfAborted();if(!Number.isSafeInteger(deadlineAt)||Date.now()>=deadlineAt)fail('LAYOUT_REQUEST_DEADLINE');};
 let bytes=Buffer.alloc(0),complete=false;const reader=response.body?.getReader();if(!reader)fail('LAYOUT_RESPONSE_BODY_MISSING');
 const cancel=()=>{void reader.cancel().catch(()=>{});};signal?.addEventListener('abort',cancel,{once:true});
 try{for(;;){check();const p=await reader.read();check();if(p.done){complete=true;break;}const remaining=LAYOUT_LIMITS.responseBytes-bytes.length;bytes=Buffer.concat([bytes,Buffer.from(p.value.subarray(0,remaining))]);if(p.value.byteLength>remaining){await reader.cancel();return {bytes,complete:false,diagnostic:'LAYOUT_RESPONSE_BYTE_LIMIT',validated:null};}}}
 catch(e){return {bytes,complete:false,diagnostic:e instanceof ScannerDenied?e.code:signal?.aborted?'LAYOUT_ABORTED':'LAYOUT_BODY_READ_FAILED',validated:null};}
 finally{signal?.removeEventListener('abort',cancel);reader.releaseLock();}
 if(Date.now()>=deadlineAt)return {bytes,complete:false,diagnostic:'LAYOUT_REQUEST_DEADLINE',validated:null};
 const len=response.headers.get('content-length');
 if(len!==null&&!response.headers.get('content-encoding')&&(!/^[0-9]+$/.test(len)||BigInt(len)!==BigInt(bytes.length)))return {bytes,complete,diagnostic:'LAYOUT_CONTENT_LENGTH_MISMATCH',validated:null};
 if(response.redirected||response.status>=300&&response.status<400)return {bytes,complete,diagnostic:'LAYOUT_REDIRECT_REJECTED',validated:null};
 if(response.status!==200)return {bytes,complete,diagnostic:'LAYOUT_HTTP_ERROR',validated:null};
 if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('content-type')||''))return {bytes,complete,diagnostic:'LAYOUT_CONTENT_TYPE',validated:null};
 try{return {bytes,complete,diagnostic:'CAPTURED',validated:parseLayoutRaw(new TextDecoder('utf-8',{fatal:true}).decode(bytes),op)};}catch(e){return {bytes,complete,diagnostic:e instanceof ScannerDenied?e.code:'LAYOUT_RESPONSE_INVALID',validated:null};}
}
