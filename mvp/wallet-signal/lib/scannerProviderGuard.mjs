import {setTimeout as delay} from 'node:timers/promises';
import {traceSpan} from './scannerTrace.mjs';
import {scannerContext,ScannerDenied,isScannerDenied} from './scannerRequestContext.mjs';
import {classifyCapacityRequest,inspectCapacityRequest} from './scannerCapacityRequest.mjs';
const installedWrappers=new WeakSet();
/** Only this module's installed transport can replace local pacing with durable rates. */
export function hasActiveProviderCapacityGuard(fetchImpl){
 const ctx=scannerContext.getStore();
 return installedWrappers.has(fetchImpl)&&typeof ctx?.lease==='string'&&!!ctx.lease&&ctx.store?.capacityMode==='provider'&&typeof ctx.store.debit==='function'&&!!ctx.controller?.signal&&!ctx.closed&&!ctx.denial&&!ctx.controller.signal.aborted;
}
export async function guardedProviderFetch(original,input,init){
 const ctx=scannerContext.getStore();
 if(!ctx)throw new ScannerDenied('UNADMITTED_PROVIDER_OPERATION');
 const signal=AbortSignal.any([ctx.controller.signal,init?.signal,input?.signal].filter(Boolean));
 const check=()=>{if(ctx.closed||ctx.controller.signal.aborted)throw ctx.denial||new ScannerDenied('REQUEST_DEADLINE');signal.throwIfAborted();};
 check();
 let charge;
 try{
  charge=await inspectCapacityRequest(input,init,{env:ctx.providerPolicyEnv||process.env,strict:ctx.store.capacityMode==='provider',signal});
  check();
  if(charge){
   let result;
   for(let attempt=0;attempt<6;attempt++){
    check();
    result=await ctx.store.debit({p_id:ctx.lease,p_kind:charge.kind,p_provider:charge.provider,p_calls:charge.calls,p_methods:charge.methods});
    check();
    // Retry only a positively identified one-second aggregate window. A long
    // window ending in one second is not a burst. Every dispatch still needs
    // a successful debit, and the caller's existing deadline bounds all waits.
    if(!['PROVIDER_BUDGET','CAPACITY_RATE_LIMIT'].includes(result.status)||result.quotaWindowSeconds!==1||result.retryAfter!==1||attempt===5)break;
    await traceSpan('provider_burst_wait',()=>delay(1000,undefined,{signal}));
   }
   if(result.status!=='ADMITTED')throw new ScannerDenied(result.status||'PROVIDER_BUDGET',['LEASE_EXPIRED','POLICY_UNAVAILABLE','CAPACITY_POLICY_UNAVAILABLE','CAPACITY_NOT_ACTIVE','SERVER_AUTH_REQUIRED','INVALID'].includes(result.status)?503:429,result.retryAfter||5);
  }
  check();
  if(charge){const usage=ctx.attempts||(ctx.attempts={rpcHttp:0,rpcCalls:0,market:0,quotes:0,other:0});if(charge.transportKind==='quote')usage.quotes++;else if(charge.kind==='rpc'){usage.rpcHttp++;usage.rpcCalls+=charge.calls;}else if(charge.kind==='market')usage.market++;else if(new URL(typeof input==='string'||input instanceof URL?input:input.url).pathname.endsWith('/swap/v2/order'))usage.quotes++;else usage.other++;}
  return await original(input,{...init,signal});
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
 globalThis.fetch=wrapped;
 globalThis[key]={installed:true};
}
export {classifyCapacityRequest as classifyScannerProvider};
