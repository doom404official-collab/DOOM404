import {inventoryDispatch,originDispatch} from './inventoryDispatch.mjs';
import {setTimeout as delay} from 'node:timers/promises';
import {traceSpan} from './scannerTrace.mjs';
import {traceIndexedRpcPhase} from './indexedRpcTrace.mjs';
import {scannerContext,ScannerDenied,isScannerDenied} from './scannerRequestContext.mjs';
import {classifyCapacityRequest,inspectCapacityRequest} from './scannerCapacityRequest.mjs';
import {assertScanCapacityDispatch} from './engineeringScanContract.mjs';
import {assertLayoutCapacityDispatch} from './engineeringLayoutContract.mjs';
const installedWrappers=new WeakSet();
const scopedDelegates=new WeakMap();
const ownershipKey=Symbol.for('doom404.scanner.provider-guard.ownership.v1');
function sharedOwnership(){
 try{const d=Object.getOwnPropertyDescriptor(globalThis,ownershipKey);return d?.writable===false&&d?.configurable===false&&Object.isFrozen(d.value)?d.value:null;}catch{return null;}
}
function scopedTransport({signal,beforeRequest},delegates,delegate=globalThis.fetch){
 const scoped=(input,init={})=>{const combined=AbortSignal.any([signal,init.signal,input?.signal].filter(Boolean));combined.throwIfAborted();beforeRequest?.(input,init);return delegate(input,{...init,signal:combined});};
 delegates.set(scoped,delegate);return scoped;
}
function sharedOwns(fetchImpl){
 try{
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,ownershipKey);
  const record=descriptor?.value;
  return descriptor?.writable===false&&descriptor?.configurable===false&&Object.isFrozen(record)&&typeof record?.owns==='function'&&record.owns(fetchImpl)===true;
 }catch{return false;}
}
/** Exact installed transport ownership survives separately bundled route modules. */
export function hasActiveProviderCapacityGuard(fetchImpl){
 const ctx=scannerContext.getStore();
 let transport=scopedDelegates.get(fetchImpl)||fetchImpl;
 // Route bundles can load distinct module instances. Only wrappers created by
 // the installed immutable factory have a private cross-bundle delegate identity.
 let exactScoped=false;
 try{const owned=sharedOwnership()?.scopedDelegateOf?.(transport);if(owned){transport=owned;exactScoped=true;}}catch{return false;}
 if(!exactScoped&&transport!==globalThis.fetch)return false;
 try{const d=Object.getOwnPropertyDescriptor(globalThis,Symbol.for('doom404.scanner.usage-transport.ownership.v1'));if(d?.writable===false&&d?.configurable===false&&Object.isFrozen(d.value)&&typeof d.value.delegateOf==='function')transport=d.value.delegateOf(transport)||transport;}catch{return false;}
 return (installedWrappers.has(transport)||sharedOwns(transport))&&typeof ctx?.lease==='string'&&!!ctx.lease&&ctx.store?.capacityMode==='provider'&&typeof ctx.store.debit==='function'&&!!ctx.controller?.signal&&!ctx.closed&&!ctx.denial&&!ctx.controller.signal.aborted;
}
/** Guaranteed transparent delegation through the captured installed transport.
 * The factory adds cancellation/observational hooks; it cannot install a custom
 * unmetered transport. Recognition affects local pacing only, never debit. */
export function createScannerScopedFetch({signal,beforeRequest}={}){
 if(beforeRequest!==undefined&&typeof beforeRequest!=='function')throw Error('INVALID_FETCH_OBSERVER');
 const owner=sharedOwnership();
 // Deliberate local reinstallation cannot replace the first immutable shared
 // identity. Its new transport remains local, as before.
 if(installedWrappers.has(globalThis.fetch)&&!sharedOwns(globalThis.fetch))return scopedTransport({signal,beforeRequest},scopedDelegates);
 if(typeof owner?.createScoped==='function')return owner.createScoped({signal,beforeRequest});
 return scopedTransport({signal,beforeRequest},scopedDelegates);
}
export async function guardedProviderFetch(original,input,init){
 const ctx=scannerContext.getStore();
 if(!ctx)throw new ScannerDenied('UNADMITTED_PROVIDER_OPERATION');
 const signal=AbortSignal.any([ctx.controller.signal,init?.signal,input?.signal].filter(Boolean));
 // Timers may be due while their callbacks are still queued. Wall-clock expiry
 // is authoritative after every awaited gate and at the native dispatch edge.
 const check=()=>{if(ctx.closed||ctx.controller.signal.aborted||ctx.requestDeadlineAt!==undefined&&(!Number.isSafeInteger(ctx.requestDeadlineAt)||Date.now()>=ctx.requestDeadlineAt))throw ctx.denial||new ScannerDenied('REQUEST_DEADLINE');signal.throwIfAborted();};
 check();
 let charge;
 try{
  charge=await traceIndexedRpcPhase(init,'policy',()=>inspectCapacityRequest(input,init,{env:ctx.providerPolicyEnv||process.env,strict:ctx.store.capacityMode==='provider',signal,scanContext:ctx}));
  check();
  if(charge){
   let result;
   for(let attempt=0;attempt<6;attempt++){
    check();
    result=await traceIndexedRpcPhase(init,'quota',()=>ctx.store.debit({p_id:ctx.lease,p_kind:charge.kind,p_provider:charge.provider,p_calls:charge.calls,p_methods:charge.methods}));
    check();
    // Retry only a positively identified one-second aggregate window. A long
    // window ending in one second is not a burst. Every dispatch still needs
    // a successful debit, and the caller's existing deadline bounds all waits.
    if(!['PROVIDER_BUDGET','CAPACITY_RATE_LIMIT'].includes(result.status)||result.quotaWindowSeconds!==1||result.retryAfter!==1||attempt===5)break;
    await traceIndexedRpcPhase(init,'burst',()=>traceSpan('provider_burst_wait',()=>delay(1000,undefined,{signal})));
   }
   if(result.status!=='ADMITTED')throw new ScannerDenied(result.status||'PROVIDER_BUDGET',['LEASE_EXPIRED','POLICY_UNAVAILABLE','CAPACITY_POLICY_UNAVAILABLE','CAPACITY_NOT_ACTIVE','SERVER_AUTH_REQUIRED','INVALID'].includes(result.status)?503:429,result.retryAfter||5);
  }
  check();
  if(charge){const usage=ctx.attempts||(ctx.attempts={rpcHttp:0,rpcCalls:0,market:0,quotes:0,other:0});if(charge.transportKind==='quote')usage.quotes++;else if(charge.kind==='rpc'){usage.rpcHttp++;usage.rpcCalls+=charge.calls;}else if(charge.kind==='market')usage.market++;else if(new URL(typeof input==='string'||input instanceof URL?input:input.url).pathname.endsWith('/swap/v2/order'))usage.quotes++;else usage.other++;}
  return await traceIndexedRpcPhase(init,'transport_headers',()=>{
   if(charge?.transportKind==='engineering_scan')assertScanCapacityDispatch(ctx,input,init,ctx.providerPolicyEnv||process.env);
   if(charge?.transportKind==='engineering_layout')assertLayoutCapacityDispatch(ctx,input,init,ctx.providerPolicyEnv||process.env);
   check();
   const response=original(input,{...init,signal});
   if(charge?.calls===1&&charge.methods?.[0]?.method==='getTokenAccountsByOwner')inventoryDispatch.getStore()?.(true);
   if(charge?.calls===1&&charge.methods?.[0]?.method==='getTransactionsForAddress')originDispatch.getStore()?.();
   return response;
  });
 }catch(error){
  if(isScannerDenied(error)){ctx.denial=error;ctx.controller.abort(error);}
  throw error;
 }
}
export function installScannerProviderGuard(){
 const key=Symbol.for('doom404.scanner.provider-guard.v1');
 if(globalThis[key])return;
 const original=globalThis.fetch;
 // Only serverless Scanner handlers import this module. CLI workers opt in via bootstrap.
 const wrapped=(input,init)=>guardedProviderFetch(original,input,init);
 installedWrappers.add(wrapped);
 // The first actual wrapper owns this immutable identity predicate. There is
 // deliberately no registration API; later installations retain local ownership
 // and duplicates conservatively keep pacing if they cannot recognize them.
 if(!Object.getOwnPropertyDescriptor(globalThis,ownershipKey)){
  const exactScopedDelegates=new WeakMap();
  Object.defineProperty(globalThis,ownershipKey,{value:Object.freeze({owns:fn=>fn===wrapped,createScoped:options=>{let delegate=wrapped;try{const d=Object.getOwnPropertyDescriptor(globalThis,Symbol.for('doom404.scanner.usage-transport.ownership.v1'));if(d?.writable===false&&d?.configurable===false&&Object.isFrozen(d.value)){const usage=d.value.transport?.();if(usage&&d.value.delegateOf(usage)===wrapped)delegate=usage;}}catch{}return scopedTransport(options,exactScopedDelegates,delegate);},scopedDelegateOf:fn=>exactScopedDelegates.get(fn)||null}),writable:false,configurable:false});
 }
 globalThis.fetch=wrapped;
 globalThis[key]={installed:true};
}
export {classifyCapacityRequest as classifyScannerProvider};
