import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {readInvestigationRpc} from '../lib/investigationRpcTransport.mjs';
import {traceIndexedRpcPhase} from '../lib/indexedRpcTrace.mjs';
import {guardedProviderFetch} from '../lib/scannerProviderGuard.mjs';
import {scannerContext,ScannerDenied} from '../lib/scannerRequestContext.mjs';
import {withScannerTrace} from '../lib/scannerTrace.mjs';

const endpoint='https://solana-mainnet.g.alchemy.com/v2/isolated-secret-fixture';
const params=['sensitive-fixture-account',{transactionDetails:'full',limit:12}];
const response=value=>Response.json({result:value});
async function traced(operation){const logs=[];const result=await withScannerTrace('token-investigation',operation,{log:(name,value)=>logs.push(JSON.parse(value))});return {result,trace:logs[0]};}

test('indexed diagnostics separate policy/debit/transport/body with one unchanged guarded request',async()=>{
 const controller=new AbortController(),calls=[],debits=[];
 const context={lease:'isolated-fixture-lease',controller,closed:false,store:{capacityMode:'provider',debit:async value=>{debits.push(value);await delay(5);return {status:'ADMITTED'};}},providerPolicyEnv:{ALCHEMY_RPC_URL:endpoint}};
 const {result,trace}=await traced(()=>scannerContext.run(context,()=>readInvestigationRpc({endpoint,method:'getTransactionsForAddress',params,id:7,signal:controller.signal,fetchImpl:(url,init)=>guardedProviderFetch(async(url,init)=>{calls.push({url,keys:Object.keys(init),body:init.body});assert.equal(Object.getOwnPropertySymbols(init).length,0);await delay(5);return response({data:[],paginationToken:null});},url,init)})));
 assert.deepEqual(result,{data:[],paginationToken:null});assert.equal(calls.length,1);assert.equal(debits.length,1);
 assert.deepEqual(calls[0].keys,['method','headers','body','signal']);assert.equal(calls[0].body,JSON.stringify({jsonrpc:'2.0',id:7,method:'getTransactionsForAddress',params}));
 for(const phase of ['headers','policy','quota','transport_headers','body'])assert.equal(trace.spans['indexed_primary_'+phase].count,1);
 const text=JSON.stringify(trace);for(const sensitive of [endpoint,params[0],'isolated-secret-fixture'])assert.equal(text.includes(sensitive),false);
});

test('HTTP rejection diagnostics keep the original error and never retry',async()=>{
 for(const [status,event] of [[401,'http_401'],[403,'http_403'],[429,'http_429'],[503,'http_5xx'],[418,'http_other']]){
  let requests=0;
  const {result,trace}=await traced(async()=>{try{await readInvestigationRpc({endpoint,method:'getTransactionsForAddress',params,id:1,signal:new AbortController().signal,fetchImpl:async()=>{requests++;return new Response('sensitive provider message',{status});}});}catch(error){return {message:error.message};}});
  assert.deepEqual(result,{message:'PROVIDER_TEMPORARILY_UNAVAILABLE'});assert.equal(requests,1);assert.equal(trace.events['indexed_primary_'+event],1);assert.equal(trace.events.indexed_primary_failed_headers,1);assert.equal(JSON.stringify(trace).includes('sensitive provider message'),false);
 }
});

test('RPC rejection records only allowlisted classes and preserves its original code',async()=>{
 for(const [code,event] of [[-32601,'rpc_method_unsupported'],[-32602,'rpc_request_rejected'],[-32005,'rpc_capacity_rejected'],[-999999,'rpc_other']]){
  const {result,trace}=await traced(async()=>{try{await readInvestigationRpc({endpoint,method:'getTransactionsForAddress',params,id:1,provider:'secondary',signal:new AbortController().signal,fetchImpl:async()=>Response.json({error:{code,message:'sensitive provider message'}})});}catch(error){return {message:error.message,code:error.code};}});
  assert.deepEqual(result,{message:'RPC_METHOD_ERROR',code});assert.equal(trace.events['indexed_secondary_'+event],1);assert.equal(trace.events.indexed_secondary_failed_rpc,1);assert.equal(JSON.stringify(trace).includes('sensitive provider message'),false);
 }
});

test('body bounds and malformed JSON retain cleanup and failure behavior',async()=>{
 let canceled=0,released=0,reads=0;
 const reader={read:async()=>reads++?{done:true}:{done:false,value:Buffer.alloc(2000001)},cancel:async()=>{canceled++;},releaseLock:()=>{released++;}};
 await assert.rejects(readInvestigationRpc({endpoint,method:'getTransactionsForAddress',params,id:1,signal:new AbortController().signal,fetchImpl:async()=>({ok:true,body:{getReader:()=>reader}})}),/BOUNDED_RESPONSE_LIMIT/);
 assert.equal(canceled,1);assert.equal(released,1);
 const {result,trace}=await traced(async()=>{try{await readInvestigationRpc({endpoint,method:'getTransactionsForAddress',params,id:1,signal:new AbortController().signal,fetchImpl:async()=>new Response('malformed sensitive JSON')});}catch(error){return error.name;}});
 assert.equal(result,'SyntaxError');assert.equal(trace.events.indexed_primary_failed_decode,1);assert.equal(trace.events.indexed_primary_invalid_json,1);
});

test('timeout and caller abort preserve the thrown object without an additional request',async()=>{
 for(const kind of ['timeout','caller']){
  const controller=new AbortController(),failure=kind==='timeout'?Object.assign(Error('sensitive timeout'),{name:'TimeoutError'}):new DOMException('sensitive cancel','AbortError');let requests=0;
  const {trace}=await traced(async()=>{await assert.rejects(readInvestigationRpc({endpoint,method:'getTransactionsForAddress',params,id:1,signal:controller.signal,fetchImpl:async()=>{requests++;if(kind==='caller')controller.abort();throw failure;}}),error=>error===failure);return null;});
  assert.equal(requests,1);assert.equal(trace.events['indexed_primary_'+(kind==='timeout'?'timeout':'request_aborted')],1);assert.equal(trace.events.indexed_primary_failed_headers,1);if(kind==='caller')assert.equal(trace.events.indexed_primary_caller_signal_aborted,1);
 }
});

test('denied debit still prevents provider dispatch and records the denied layer',async()=>{
 const controller=new AbortController();let debits=0,dispatches=0;
 const context={lease:'isolated-fixture-lease',controller,closed:false,store:{capacityMode:'provider',debit:async()=>{debits++;return {status:'PROVIDER_BUDGET'};}},providerPolicyEnv:{ALCHEMY_RPC_URL:endpoint}};
 const {trace}=await traced(()=>scannerContext.run(context,async()=>{await assert.rejects(readInvestigationRpc({endpoint,method:'getTransactionsForAddress',params,id:1,signal:controller.signal,fetchImpl:(url,init)=>guardedProviderFetch(async()=>{dispatches++;return response({});},url,init)}),error=>error instanceof ScannerDenied&&error.code==='PROVIDER_BUDGET');return null;}));
 assert.equal(debits,1);assert.equal(dispatches,0);assert.equal(trace.spans.indexed_primary_quota.count,1);assert.equal(trace.spans.indexed_primary_transport_headers,undefined);assert.equal(trace.events.indexed_primary_admission_denied,1);
});

test('observation failure cannot skip or replace the guarded operation',async()=>{
 let operations=0;const failure=Error('original operation failure'),init={};
 Object.defineProperty(init,Symbol.for('doom404.scanner.indexed-rpc-trace.v1'),{value:()=>{throw Error('diagnostic failure');}});
 assert.equal(await traceIndexedRpcPhase(init,'quota',async()=>{operations++;return 7;}),7);
 await assert.rejects(traceIndexedRpcPhase(init,'quota',async()=>{operations++;throw failure;}),error=>error===failure);
 assert.equal(operations,2);
});

test('non-indexed requests keep their response and add no indexed telemetry',async()=>{
 const {result,trace}=await traced(()=>readInvestigationRpc({endpoint,method:'getTokenLargestAccounts',params,id:1,signal:new AbortController().signal,fetchImpl:async()=>response({value:[]})}));
 assert.deepEqual(result,{value:[]});assert.deepEqual(trace.events,{});assert.deepEqual(trace.spans,{});
});
