import test from 'node:test';
import assert from 'node:assert/strict';
import {createScannerQuotaStore} from '../lib/scannerQuotaStore.mjs';
import {withScannerTrace} from '../lib/scannerTrace.mjs';

const env={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'synthetic-private-credential'};
function delayedResponse(ms,calls){return async(url,{signal})=>{
 calls.push(url.split('/').at(-1));
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve(Response.json(url.includes('finish')?true:{status:'ADMITTED'}));},ms);
  function cancel(){clearTimeout(timer);reject(signal.reason);}
  signal.addEventListener('abort',cancel,{once:true});
 });
};}
test('observed 3.2-second quota-store tail completes once without retry or lost acknowledgement',async()=>{
 const calls=[],store=createScannerQuotaStore({env,fetchImpl:delayedResponse(3200,calls)});
 const [admission,debit,finished]=await Promise.all([store.admit({}),store.debit({p_calls:1}),store.finish({})]);
 assert.equal(admission.status,'ADMITTED');assert.equal(debit.status,'ADMITTED');assert.equal(finished,true);
 assert.deepEqual(calls.sort(),['scanner_admit_v2','scanner_debit_v1','scanner_finish_v1']);
});
test('expired mutating quota transport remains bounded, fails closed and is never retried',async()=>{
 const calls=[],logs=[],store=createScannerQuotaStore({env,timeoutMs:20,fetchImpl:delayedResponse(200,calls)});
 await withScannerTrace('fixture',async()=>{await assert.rejects(store.debit({p_calls:1}),/QUOTA_STORE_UNAVAILABLE/);return new Response();},{log:(...parts)=>logs.push(parts)});
 assert.deepEqual(calls,['scanner_debit_v1']);
 assert.equal(JSON.parse(logs[0][1]).events.quota_transport_timeout,1);
 const serialized=JSON.stringify(logs);assert.ok(!serialized.includes(env.SUPABASE_SERVICE_ROLE_KEY));assert.ok(!serialized.includes(env.SUPABASE_URL));
});
