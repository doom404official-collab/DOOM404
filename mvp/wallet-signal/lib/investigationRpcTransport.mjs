import {traceEvent,traceSpan} from './scannerTrace.mjs';
import {attachIndexedRpcTrace} from './indexedRpcTrace.mjs';

/** The existing admitted transport, limits and errors, with fixed-name indexed
 * diagnostics. No endpoint, account, request parameters or provider message is
 * logged. Header timing includes the existing admission/debit before dispatch;
 * it is not a claim to measure DNS/TLS/TTFB separately. */
export async function readInvestigationRpc({endpoint,method,params,id,signal,provider='primary',fetchImpl=fetch,captureResult}={}){
 const body=JSON.stringify({jsonrpc:'2.0',id,method,params});
 const requestSignal=AbortSignal.any([signal,AbortSignal.timeout(3500)]);
 const indexed=method==='getTransactionsForAddress',role=provider==='secondary'?'secondary':'primary';
 const span=(name,operation)=>indexed?traceSpan('indexed_'+role+'_'+name,operation):operation();
 const event=name=>{if(indexed)traceEvent('indexed_'+role+'_'+name);};
 let phase='headers';
 try{
  const init={method:'POST',headers:{'content-type':'application/json'},body,signal:requestSignal};
  const response=await span('headers',()=>fetchImpl(endpoint,indexed?attachIndexedRpcTrace(init,role):init));
  if(!response.ok){event(response.status===401?'http_401':response.status===403?'http_403':response.status===429?'http_429':response.status>=500&&response.status<=599?'http_5xx':'http_other');const failure=Error('PROVIDER_TEMPORARILY_UNAVAILABLE');
   // Only an explicit indexed 503 is a temporary routing hint. Never
   // forward provider text, URLs, response bodies or user-supplied RPC codes.
   if(indexed&&response.status===503&&!requestSignal.aborted)failure.indexedServiceUnavailable=true;
   throw failure;}
  phase='body';
  let wire;
  const payload=await span('body',async()=>{
   const reader=response.body.getReader(),chunks=[];let size=0;
   try{while(true){const item=await reader.read();if(item.done)break;size+=item.value.byteLength;if(size>2000000){await reader.cancel();throw Error('BOUNDED_RESPONSE_LIMIT');}chunks.push(item.value);}}
   finally{reader.releaseLock();}
   phase='decode';wire=Buffer.concat(chunks).toString();return JSON.parse(wire);
  });
  phase='rpc';
  if(payload.error){event(payload.error.code===-32601?'rpc_method_unsupported':payload.error.code===-32602?'rpc_request_rejected':[-32005,-32016].includes(payload.error.code)?'rpc_capacity_rejected':'rpc_other');const error=Error('RPC_METHOD_ERROR');error.code=payload.error.code;throw error;}
  if(captureResult){
   if(method!=='getTransaction'||payload.id!==id||payload.jsonrpc!=='2.0'||!Object.hasOwn(payload,'result')||
      Object.keys(payload).some(k=>!['jsonrpc','id','result'].includes(k)))throw Error('BODY_ENVELOPE');
   captureResult(wire);
  }
  return payload.result;
 }catch(error){
  event('failed_'+phase);
  if(signal?.aborted)event('caller_signal_aborted');
  if(requestSignal.aborted)event('combined_signal_aborted');
  event(error?.name==='TimeoutError'?'timeout':['PROVIDER_BUDGET','CAPACITY_RATE_LIMIT','CAPACITY_EXHAUSTED','LEASE_EXPIRED','REQUEST_DEADLINE','QUOTA_STORE_UNAVAILABLE'].includes(error?.code)?'admission_denied':signal?.aborted?'request_aborted':error?.name==='AbortError'?'transport_aborted':error?.message==='BOUNDED_RESPONSE_LIMIT'?'response_bound':error instanceof SyntaxError?'invalid_json':'failure');
  throw error;
 }
}
