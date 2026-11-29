import test from 'node:test';import assert from 'node:assert/strict';
import {createReliableConnection} from '../lib/reliableConnection.js';
import {installScannerProviderGuard,hasActiveProviderCapacityGuard} from '../lib/scannerProviderGuard.mjs';
import {scannerContext,ScannerDenied} from '../lib/scannerRequestContext.mjs';
const endpoint='https://solana-mainnet.g.alchemy.com/v2/synthetic-test-only';
const guardKey=Symbol.for('doom404.scanner.provider-guard.v1');
const turn=()=>new Promise(r=>setImmediate(r));
function ctx(){return {lease:crypto.randomUUID(),controller:new AbortController(),closed:false,store:{capacityMode:'provider',debit:async()=>({status:'ADMITTED'})},providerPolicyEnv:{ALCHEMY_RPC_URL:endpoint}};}
async function fixture(fn){const previous=globalThis.fetch,record=globalThis[guardKey],timer=globalThis.setTimeout;let transports=0,debits=0;const waits=[];const c=ctx();
 globalThis.setTimeout=(fn,ms,...args)=>{waits.push(ms);return timer(fn,ms,...args);};
 globalThis.fetch=async(_u,init)=>{transports++;const p=JSON.parse(init.body);return Response.json({jsonrpc:'2.0',id:p.id,result:42});};delete globalThis[guardKey];installScannerProviderGuard();c.store.debit=async()=>{debits++;return {status:'ADMITTED'};};
 try{await fn({c,waits,counts:()=>({transports,debits}),guarded:globalThis.fetch});}finally{globalThis.fetch=previous;globalThis.setTimeout=timer;if(record)globalThis[guardKey]=record;else delete globalThis[guardKey];}}
test('only exact installed guard with live provider admission skips fixed pacing, every dispatch remains charged',()=>fixture(async({c,guarded,waits,counts})=>{
 const connection=createReliableConnection({primary:endpoint,fallbacks:'',retries:0});
 await scannerContext.run(c,async()=>{assert.equal(hasActiveProviderCapacityGuard(guarded),true);assert.deepEqual((await Promise.all([connection._rpcRequest('getBalance',[]),connection._rpcRequest('getBalance',[])])).map(r=>r.result),[42,42]);});
 assert.equal(waits.includes(300),false);assert.deepEqual(counts(),{transports:2,debits:2});
}));
test('custom guarded wrapper and legacy admission retain fixed pacing',()=>fixture(async({c,guarded,waits})=>{
 const wrapped=(...args)=>guarded(...args);await scannerContext.run(c,async()=>{assert.equal(hasActiveProviderCapacityGuard(wrapped),false);await createReliableConnection({primary:endpoint,fallbacks:'',retries:0,fetchImpl:wrapped})._rpcRequest('getBalance',[]);});assert.equal(waits.filter(x=>x===300).length,1);
 c.store.capacityMode='legacy';await scannerContext.run(c,async()=>{assert.equal(hasActiveProviderCapacityGuard(guarded),false);await createReliableConnection({primary:endpoint,fallbacks:'',retries:0})._rpcRequest('getBalance',[]);});assert.equal(waits.filter(x=>x===300).length,2);
}));
test('global capacity denial cannot become uncharged transport or retry/failover',()=>fixture(async({c,counts})=>{
 c.store.debit=async()=>({status:'CAPACITY_EXHAUSTED',retryAfter:20});await assert.rejects(scannerContext.run(c,()=>createReliableConnection({primary:endpoint,fallbacks:endpoint+'/fallback',retries:2})._rpcRequest('getBalance',[])),e=>e.code==='CAPACITY_EXHAUSTED');assert.equal(counts().transports,0);
}));
test('admission cancellation interrupts legacy pacing with no late transport',()=>fixture(async({c,counts})=>{
 c.store.capacityMode='legacy';const run=scannerContext.run(c,()=>createReliableConnection({primary:endpoint,fallbacks:'',retries:0})._rpcRequest('getBalance',[]));await turn();c.controller.abort(new ScannerDenied('REQUEST_DEADLINE'));await assert.rejects(run);assert.equal(counts().transports,0);
}));
test('admission cancellation interrupts custom-fetch retry backoff and prevents later fetch',async()=>{
 const context=ctx();let attempts=0;const connection=createReliableConnection({primary:endpoint,fallbacks:'',retries:2,fetchImpl:async()=>{attempts++;setImmediate(()=>context.controller.abort());return new Response('',{status:429});}});
 await assert.rejects(scannerContext.run(context,()=>connection._rpcRequest('getBalance',[])));assert.equal(attempts,1);
});
test('removing fixed pacing retains durable one-second aggregate wait and renewed debit',()=>fixture(async({c,waits,counts})=>{
 const started=performance.now();let reservations=0;c.store.debit=async()=>++reservations===1?{status:'CAPACITY_RATE_LIMIT',quotaWindowSeconds:1,retryAfter:1}:{status:'ADMITTED'};
 await scannerContext.run(c,()=>createReliableConnection({primary:endpoint,fallbacks:'',retries:0})._rpcRequest('getBalance',[]));
 assert.equal(reservations,2);assert.equal(counts().transports,1);assert.ok(performance.now()-started>=950,'durable burst wait remains in force');assert.equal(waits.includes(300),false);
}));
test('unguarded, closed, aborted and incomplete contexts never authorize pacing removal',()=>fixture(async({c,guarded})=>{
 assert.equal(hasActiveProviderCapacityGuard(guarded),false);
 await scannerContext.run(c,async()=>{c.closed=true;assert.equal(hasActiveProviderCapacityGuard(guarded),false);c.closed=false;const old=c.controller;delete c.controller;assert.equal(hasActiveProviderCapacityGuard(guarded),false);c.controller=old;c.controller.abort();assert.equal(hasActiveProviderCapacityGuard(guarded),false);});
}));
