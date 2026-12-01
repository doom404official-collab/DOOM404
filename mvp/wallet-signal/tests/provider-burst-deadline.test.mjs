import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PublicKey} from '@solana/web3.js';
import {createReliableConnection} from '../lib/reliableConnection.js';
import {guardedProviderFetch} from '../lib/scannerProviderGuard.mjs';
import {scannerContext,ScannerDenied} from '../lib/scannerRequestContext.mjs';
const endpoint='https://synthetic.alchemy.invalid/',body=JSON.stringify({jsonrpc:'2.0',id:1,method:'getAccountInfo',params:[]});
const burst={status:'PROVIDER_BUDGET',retryAfter:1,quotaWindowSeconds:1};
function context(debit){return {lease:crypto.randomUUID(),controller:new AbortController(),closed:false,store:{debit}};}
function deferred(){let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};}
const turn=()=>new Promise(resolve=>setImmediate(resolve));

test('a caller already aborted cannot debit or dispatch a provider request',async()=>{
 const local=new AbortController();local.abort();let debits=0,transports=0;const ctx=context(async()=>{debits++;return {status:'ADMITTED'};});
 await assert.rejects(scannerContext.run(ctx,()=>guardedProviderFetch(async()=>{transports++;},endpoint,{body,signal:local.signal})),{name:'AbortError'});
 assert.equal(debits,0);assert.equal(transports,0);assert.equal(ctx.attempts,undefined);
});
test('local transport cancellation interrupts a short-burst wait before another debit',async()=>{
 const local=new AbortController();let debits=0,transports=0;const ctx=context(async()=>{debits++;return burst;});
 const run=scannerContext.run(ctx,()=>guardedProviderFetch(async()=>{transports++;},endpoint,{body,signal:local.signal}));await turn();local.abort();await assert.rejects(run,{name:'AbortError'});
 assert.equal(debits,1);assert.equal(transports,0);assert.equal(ctx.attempts,undefined);
});
test('an admitted debit resolving after caller cancellation never becomes a late charged transport',async()=>{
 const gate=deferred(),local=new AbortController();let debits=0,transports=0;const ctx=context(async()=>{debits++;return gate.promise;});
 const run=scannerContext.run(ctx,()=>guardedProviderFetch(async()=>{transports++;},endpoint,{body,signal:local.signal}));await turn();local.abort();gate.resolve({status:'ADMITTED'});await assert.rejects(run,{name:'AbortError'});
 assert.equal(debits,1,'a committed reservation is not erased');assert.equal(transports,0);assert.equal(ctx.attempts,undefined);
});
test('outer request deadline cancels waits and preserves fail-closed admission state',async()=>{
 let debits=0,transports=0;const ctx=context(async()=>{debits++;return burst;});const run=scannerContext.run(ctx,()=>guardedProviderFetch(async()=>{transports++;},endpoint,{body}));await turn();ctx.denial=new ScannerDenied('REQUEST_DEADLINE');ctx.closed=true;ctx.controller.abort(ctx.denial);await assert.rejects(run);
 assert.equal(debits,1);assert.equal(transports,0);assert.equal(ctx.denial.code,'REQUEST_DEADLINE');assert.equal(ctx.attempts,undefined);
});
test('ambiguous or non-short quota windows, request ceilings and expired leases never retry',async()=>{
 const cases=[{status:'PROVIDER_BUDGET',retryAfter:1},...[60,3600,86400].map(quotaWindowSeconds=>({status:'PROVIDER_BUDGET',retryAfter:1,quotaWindowSeconds})),{status:'PROVIDER_BUDGET',retryAfter:2,quotaWindowSeconds:1},{status:'REQUEST_BUDGET',retryAfter:1,quotaWindowSeconds:1},{status:'LEASE_EXPIRED',retryAfter:1,quotaWindowSeconds:1}];
 for(const denial of cases){let debits=0,transports=0;const ctx=context(async()=>{debits++;return denial;});await assert.rejects(scannerContext.run(ctx,()=>guardedProviderFetch(async()=>{transports++;},endpoint,{body})),error=>error.code===denial.status);assert.equal(debits,1);assert.equal(transports,0);assert.equal(ctx.denial.code,denial.status);assert.equal(ctx.controller.signal.aborted,true);}
});
test('initial six sources plus early worker share the unchanged atomic four-per-second ceiling',async()=>{
 const start=performance.now(),used=new Map(),dispatches=new Map(),attempts=[];
 const store={debit:async args=>{const bucket=Math.floor((performance.now()-start)/1000),n=used.get(bucket)||0,admitted=n<4;attempts.push({lease:args.p_id,bucket,admitted});if(!admitted)return burst;used.set(bucket,n+1);return {status:'ADMITTED'};}};
 const work=Array.from({length:7},()=>{const ctx=context(store.debit);return scannerContext.run(ctx,()=>guardedProviderFetch(async()=>{const bucket=Math.floor((performance.now()-start)/1000);dispatches.set(bucket,(dispatches.get(bucket)||0)+1);return Response.json({result:true});},endpoint,{body}));});
 await Promise.all(work);assert.equal([...dispatches.values()].reduce((a,b)=>a+b,0),7);assert.ok([...used.values()].every(n=>n<=4));assert.ok([...dispatches.values()].every(n=>n<=4));assert.ok(attempts.some(a=>!a.admitted));
});
test('short-burst exhaustion has a finite six-debit ceiling and no unadmitted transport',async()=>{
 let debits=0,transports=0;const ctx=context(async()=>{debits++;return burst;});await assert.rejects(scannerContext.run(ctx,()=>guardedProviderFetch(async()=>{transports++;},endpoint,{body})),error=>error.code==='PROVIDER_BUDGET');assert.equal(debits,6);assert.equal(transports,0);assert.equal(ctx.controller.signal.aborted,true);
});
test('second-position getTokenSupply survives two short waits with concentration headroom and never dispatches after the old local deadline',async()=>{
 const mint=new PublicKey('98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump');
 async function pair(timeoutMs){let debit=0;const transports=[],ctx=context(async()=>{debit++;return debit===2||debit===3?burst:{status:'ADMITTED'};});
  const original=async(_url,init)=>{assert.equal(init.signal.aborted,false,'no late transport after local expiry');const payload=JSON.parse(init.body);transports.push(payload.method);return Response.json({jsonrpc:'2.0',id:payload.id,result:payload.method==='getTokenSupply'?{context:{slot:1},value:{amount:'1000',decimals:6,uiAmount:.001,uiAmountString:'0.001'}}:{context:{slot:1},value:[]}});};
  const connection=createReliableConnection({primary:endpoint,fallbacks:'',timeoutMs,retries:0,fetchImpl:(url,init)=>guardedProviderFetch(original,url,init)});
  const outcomes=await scannerContext.run(ctx,()=>Promise.allSettled([connection.getTokenLargestAccounts(mint,'confirmed'),connection.getTokenSupply(mint,'confirmed')]));return {outcomes,transports,debit};
 }
 const old=await pair(2500);assert.equal(old.outcomes[0].status,'fulfilled');assert.equal(old.outcomes[1].status,'rejected');assert.deepEqual(old.transports,['getTokenLargestAccounts']);assert.equal(old.debit,3,'deadline stops the third supply debit before it can reserve quota');
 const corrected=await pair(5000);assert.ok(corrected.outcomes.every(r=>r.status==='fulfilled'));assert.deepEqual(corrected.transports,['getTokenLargestAccounts','getTokenSupply']);assert.equal(corrected.debit,4);
 const route=fs.readFileSync(new URL('../app/api/token-concentration/route.js',import.meta.url),'utf8');assert.match(route,/timeoutMs:5000,retries:0/);assert.match(route,/setTimeout\(\(\)=>deadlineController.abort\(\),9000\)/);
});
