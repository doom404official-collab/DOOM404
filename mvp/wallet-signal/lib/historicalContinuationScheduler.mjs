import {continuationDecision} from './progressiveContinuation.mjs';
// Pure scheduler selection. Claim RPC remains authoritative for concurrency and budget.
export function selectHistoricalContinuation(rows,{now=Date.now(),limit=1}={}){
 if(!Array.isArray(rows)||!Number.isSafeInteger(limit)||limit<1||limit>4||!Number.isFinite(now))throw Error('INVALID_CONTINUATION_SELECTION');
 const seen=new Set(),eligible=[];
 for(const row of rows){
  if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(row?.mint||'')||seen.has(row.mint))continue;
  seen.add(row.mint);
  const decision=continuationDecision(row,now);
  if(decision.eligible)eligible.push({mint:row.mint,retryAt:decision.retryAt});
 }
 return eligible.sort((a,b)=>a.retryAt-b.retryAt||a.mint.localeCompare(b.mint)).slice(0,limit);
}
// One bounded tick. No retry loop, no unmetered RPC, no coverage inference.
export async function runHistoricalContinuationTick({enabled=false,select,execute,signal}={}){
 if(!enabled)return {status:'disabled'};
 if(typeof select!=='function'||typeof execute!=='function')throw Error('INVALID_CONTINUATION_WORKER');
 signal?.throwIfAborted();
 const candidate=await select({signal});
 if(!candidate)return {status:'idle'};
 if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(candidate.mint||''))throw Error('INVALID_CONTINUATION_MINT');
 signal?.throwIfAborted();
 const result=await execute(candidate.mint,{signal});
 return {status:'batch_returned',mint:candidate.mint,result};
}
