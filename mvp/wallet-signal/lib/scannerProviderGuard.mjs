import {setTimeout as delay} from 'node:timers/promises';
import {traceSpan} from './scannerTrace.mjs';
import {scannerContext,ScannerDenied,isScannerDenied} from './scannerRequestContext.mjs';
function classify(input,init){
 const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);
 if(url.protocol!=='https:')throw new ScannerDenied('PROVIDER_HTTPS_REQUIRED');
 const host=url.hostname;
 if(host.endsWith('.supabase.co'))return null;
 let body;try{if(typeof init?.body==='string'&&init.body.length<=2000000)body=JSON.parse(init.body);}catch{}
 const rpc=Array.isArray(body)?body:body?.jsonrpc==='2.0'?[body]:[];
 if(rpc.length&&rpc.every(x=>x?.jsonrpc==='2.0'&&typeof x.method==='string'))return {kind:'rpc',provider:host.includes('alchemy')?'alchemy':host.includes('helius')?'helius':'configured_rpc',calls:rpc.length};
 if(host==='api.dexscreener.com')return {kind:'market',provider:'market',calls:1};
 return {kind:'other',provider:'other',calls:1};
}
export async function guardedProviderFetch(original,input,init){
 const ctx=scannerContext.getStore();
 if(!ctx)throw new ScannerDenied('UNADMITTED_PROVIDER_OPERATION');
 const signal=AbortSignal.any([ctx.controller.signal,init?.signal,input?.signal].filter(Boolean));
 const check=()=>{if(ctx.closed||ctx.controller.signal.aborted)throw ctx.denial||new ScannerDenied('REQUEST_DEADLINE');signal.throwIfAborted();};
 check();
 let charge;
 try{
  charge=classify(input,init);
  if(charge){
   let result;
   for(let attempt=0;attempt<6;attempt++){
    check();
    result=await ctx.store.debit({p_id:ctx.lease,p_kind:charge.kind,p_provider:charge.provider,p_calls:charge.calls});
    check();
    // Retry only a positively identified one-second aggregate window. A long
    // window ending in one second is not a burst. Every dispatch still needs
    // a successful debit, and the caller's existing deadline bounds all waits.
    if(result.status!=='PROVIDER_BUDGET'||result.quotaWindowSeconds!==1||result.retryAfter!==1||attempt===5)break;
    await traceSpan('provider_burst_wait',()=>delay(1000,undefined,{signal}));
   }
   if(result.status!=='ADMITTED')throw new ScannerDenied(result.status||'PROVIDER_BUDGET',result.status==='LEASE_EXPIRED'?503:429,result.retryAfter||5);
  }
  check();
  if(charge){const usage=ctx.attempts||(ctx.attempts={rpcHttp:0,rpcCalls:0,market:0,quotes:0,other:0});if(charge.kind==='rpc'){usage.rpcHttp++;usage.rpcCalls+=charge.calls;}else if(charge.kind==='market')usage.market++;else if(new URL(typeof input==='string'||input instanceof URL?input:input.url).pathname.endsWith('/swap/v2/order'))usage.quotes++;else usage.other++;}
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
 globalThis.fetch=(input,init)=>guardedProviderFetch(original,input,init);
 globalThis[key]={installed:true};
}
export {classify as classifyScannerProvider};
