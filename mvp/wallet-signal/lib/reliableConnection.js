import {hasActiveProviderCapacityGuard,createScannerScopedFetch} from './scannerProviderGuard.mjs';
import {isScannerDenied,scannerContext} from './scannerRequestContext.mjs';
import {traceSpan,traceEvent} from './scannerTrace.mjs';
import { Connection } from "@solana/web3.js";

/**
 * Server-side Solana RPC connection with bounded retry, timeout and failover.
 * SOLANA_RPC_URL and SOLANA_RPC_FALLBACK_URLS are server-only environment variables.
 * Never expose provider credentials through NEXT_PUBLIC_ variables.
 */
export function createReliableConnection({
  primary = process.env.SOLANA_RPC_URL || process.env.ALCHEMY_RPC_URL || process.env.HELIUS_RPC_URL || "https://api.mainnet-beta.solana.com",
  fallbacks = process.env.SOLANA_RPC_FALLBACK_URLS || process.env.ALCHEMY_RPC_URL || process.env.ALCHEMY_SOLANA_ARCHIVE_RPC_URL || "",
  timeoutMs = 8000,
  retries = 2,
  fetchImpl = fetch,
  maxResponseBytes
} = {}) {
  const endpoints = [...new Set([primary, ...fallbacks.split(",").map((x) => x.trim())].filter(Boolean))];
  if (!endpoints.length || !endpoints.every((url) => /^https:\/\//i.test(url))) {
    throw new Error("RPC endpoints must use HTTPS");
  }
  // The installed factory selects its exact metered dispatcher, even when the
  // framework later wraps global fetch. Explicit custom transports keep pacing.
  if(fetchImpl===globalThis.fetch&&scannerContext.getStore()?.store?.capacityMode==='provider')fetchImpl=createScannerScopedFetch();
  let nextSlot = Promise.resolve();
  function wait(ms,signal){
    return new Promise((resolve,reject)=>{
      if(signal?.aborted){reject(signal.reason||new DOMException('Aborted','AbortError'));return;}
      const finish=()=>{signal?.removeEventListener('abort',abort);resolve();};
      const timer=setTimeout(finish,ms);
      const abort=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);reject(signal.reason||new DOMException('Aborted','AbortError'));};
      signal?.addEventListener('abort',abort,{once:true});
    });
  }
  function pace(signal) {
    if(hasActiveProviderCapacityGuard?.(fetchImpl))return Promise.resolve();
    const slot=nextSlot.then(()=>wait(300,signal));
    nextSlot=slot.catch(()=>{});
    // A queued caller must observe cancellation immediately, while the queue
    // itself retains its ordering until the preceding reservation completes.
    return new Promise((resolve,reject)=>{
      const abort=()=>{signal?.removeEventListener('abort',abort);reject(signal.reason||new DOMException('Aborted','AbortError'));};
      if(signal?.aborted){abort();return;}
      signal?.addEventListener('abort',abort,{once:true});
      slot.then(value=>{signal?.removeEventListener('abort',abort);resolve(value);},error=>{signal?.removeEventListener('abort',abort);reject(error);});
    });
  }
  function backoff(response, attempt) {
    const value = response?.headers?.get?.("retry-after");
    const seconds = value && /^\d+(\.\d+)?$/.test(value) ? Number(value) : NaN;
    const headerDelay = Number.isFinite(seconds) ? seconds * 1000 : 0;
    return Math.min(5000, Math.max(headerDelay, 700 * (2 ** attempt)));
  }
  async function resilientFetch(_url, init = {}) {
    const contextSignal=scannerContext?.getStore?.()?.controller?.signal;
    const requestSignal=contextSignal?AbortSignal.any([contextSignal,init.signal].filter(Boolean)):init.signal;
    let lastError;
    for (const endpoint of endpoints) {
      for (let attempt = 0; attempt <= retries; attempt++) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        const onAbort = () => controller.abort();
        if (requestSignal?.aborted) controller.abort();
        requestSignal?.addEventListener?.("abort", onAbort, { once: true });
        let retryWait = 700 * (2 ** attempt);
        try {
          await traceSpan('provider_pacing',()=>pace(controller.signal));
          controller.signal.throwIfAborted();
          let response = await fetchImpl(endpoint, { ...init, signal: controller.signal });
          if(Number.isSafeInteger(maxResponseBytes)&&maxResponseBytes>0&&response.body?.getReader){
            const reader=response.body.getReader(),chunks=[];let size=0;
            try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxResponseBytes){controller.abort();throw Error("RPC response exceeds bounded size");}chunks.push(value);}}
            finally{reader.releaseLock();}
            const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
            response=new Response(bytes,{status:response.status,statusText:response.statusText,headers:response.headers});
          }
          if (response.ok) {
            // JSON-RPC errors can arrive with HTTP 200. Retry only transient server errors.
            const payload = await traceSpan('rpc_response_decode',()=>response.clone().json());
            const code = payload?.error?.code;
            if (code === -32005 || code === -32004) {
              lastError = new Error("Transient Solana RPC error " + code);
            } else {
              return response;
            }
          } else if (response.status === 429 || response.status >= 500) {
            lastError = new Error("Solana RPC HTTP " + response.status);
            retryWait = backoff(response, attempt);
          } else {
            return response; // permanent HTTP error: preserve for web3.js
          }
        } catch (error) {
          if (requestSignal?.aborted||isScannerDenied?.(error)) throw error;
          lastError = error;
        } finally {
          clearTimeout(timeout);
          requestSignal?.removeEventListener?.("abort", onAbort);
        }
        if (attempt < retries){traceEvent('provider_retry');await traceSpan('provider_retry_wait',()=>wait(retryWait,requestSignal));}
      }
    }
    throw new Error("Solana RPC unavailable after retry and fallback", { cause: lastError });
  }
  return new Connection(primary, {
    commitment: "confirmed",
    disableRetryOnRateLimit: true,
    fetch: resilientFetch
  });
}
