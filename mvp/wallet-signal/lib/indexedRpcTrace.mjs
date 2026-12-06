import {performance} from 'node:perf_hooks';
import {recordTraceDuration} from './scannerTrace.mjs';

// The installed guard can belong to another route bundle. A non-enumerable
// local observer survives that direct call without becoming an HTTP option.
// It receives only fixed phase names and durations, never an operation callback,
// so observing a phase cannot skip or replace admission or transport.
const observerKey=Symbol.for('doom404.scanner.indexed-rpc-trace.v1');
const phases=new Set(['policy','quota','burst','transport_headers']);
export function attachIndexedRpcTrace(init,provider){
 const role=provider==='secondary'?'secondary':'primary';
 Object.defineProperty(init,observerKey,{value:(phase,elapsed)=>{if(phases.has(phase))recordTraceDuration('indexed_'+role+'_'+phase,elapsed);}});
 return init;
}
export async function traceIndexedRpcPhase(init,phase,operation){
 const record=init?.[observerKey];if(typeof record!=='function'||!phases.has(phase))return operation();
 const start=performance.now();
 try{return await operation();}
 finally{try{record(phase,performance.now()-start);}catch{/* Diagnostics cannot alter admission or transport outcome. */}}
}
