import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyCapacityRequest as classify,inspectCapacityRequest as inspect} from '../lib/scannerCapacityRequest.mjs';
const url='https://solana-mainnet.g.alchemy.com/v2/synthetic-key',helius='https://mainnet.helius-rpc.com/?api-key=synthetic-key',env={ALCHEMY_RPC_URL:url,HELIUS_RPC_URL:helius,SUPABASE_URL:'https://fixture.supabase.co'},options={env,strict:true};
const op=(method='getAccountInfo',params=[])=>({jsonrpc:'2.0',id:1,method,params}),body=x=>({method:'POST',body:JSON.stringify(x)});
for(const [endpoint,provider] of [[url,'alchemy'],[helius,'helius']])test('capacity classification binds exact configured '+provider+' transport',()=>{assert.deepEqual(classify(endpoint,body(op()),options),{kind:'rpc',provider,calls:1,methods:[{method:'getAccountInfo',calls:1}]});});
for(const endpoint of ['https://alchemy.evil.invalid/v2/synthetic-key','https://solana-mainnet.g.alchemy.com.evil.invalid/v2/synthetic-key',url+'-other',helius+'&other=1'])test('strict capacity rejects unconfigured RPC endpoint '+new URL(endpoint).hostname,()=>{assert.throws(()=>classify(endpoint,body(op()),options),/PROVIDER_NOT_CONFIGURED/);});
for(const value of [[],[op(),{}],[op(),null],[op(),{jsonrpc:'2.0',method:1}],Array.from({length:101},()=>op()),{jsonrpc:'1.0',method:'getAccountInfo'},op('getAccountInfo',{}),op('bad-method')])test('malformed or partial RPC batch cannot become cheap HTTP '+JSON.stringify(value).slice(0,70),()=>{assert.throws(()=>classify(url,body(value),options),/INVALID_RPC/);});
test('complete batch preserves method counts and parameter-dependent reservation',()=>{assert.deepEqual(classify(url,body([op(),op(),op('getTransactionsForAddress',['synthetic',{limit:101,transactionDetails:'full'}]),op('getTransactionsForAddress',['synthetic',{limit:1000,transactionDetails:'signatures'}])]),options),{kind:'rpc',provider:'alchemy',calls:4,methods:[{method:'getAccountInfo',calls:2},{method:'getTransactionsForAddress',calls:1,maxResults:101,responseType:'full'},{method:'getTransactionsForAddress',calls:1,maxResults:1000,responseType:'signatures'}]});});
test('omitted history limits reserve documented maximum before dispatch',()=>{assert.deepEqual(classify(helius,body(op('getTransactionsForAddress',['synthetic'])),options).methods,[{method:'getTransactionsForAddress',calls:1,maxResults:1000,responseType:'full'}]);});
for(const config of [{limit:0},{limit:1001},{limit:1.5},{transactionDetails:'accounts'},[]])test('invalid history reservation rejects '+JSON.stringify(config),()=>{assert.throws(()=>classify(url,body(op('getTransactionsForAddress',['synthetic',config])),options),/INVALID_RPC/);});
test('oversized UTF8 body and malformed provider JSON fail closed',()=>{for(const b of ['{',' '.repeat(2000001),JSON.stringify({a:'é'.repeat(1000000)})])assert.throws(()=>classify(url,{body:b},options),/INVALID_(PROVIDER_BODY|RPC_OPERATION)/);});
test('actual Request body is inspected without consuming original transport',async()=>{const raw=JSON.stringify(op('getTransactionsForAddress',['synthetic',{limit:12}])),request=new Request(helius,{method:'POST',body:raw});const result=await inspect(request,undefined,options);assert.equal(result.provider,'helius');assert.equal(result.methods[0].maxResults,12);assert.equal(await request.text(),raw);});
test('Request override body determines actual transport cost',async()=>{const request=new Request(url,body(op()));const result=await inspect(request,body(op('getTransaction')),options);assert.equal(result.methods[0].method,'getTransaction');});
test('already cancelled Request inspection rejects before cost classification',async()=>{const controller=new AbortController();controller.abort(Error('synthetic-cancel'));await assert.rejects(inspect(new Request(url,body(op())),undefined,{...options,signal:controller.signal}),/synthetic-cancel/);});
test('strict Vault exemption binds configured origin and API path',()=>{assert.equal(classify(env.SUPABASE_URL+'/rest/v1/rpc/synthetic',body({}),options),null);for(const endpoint of ['https://other.supabase.co/rest/v1/rpc/synthetic',env.SUPABASE_URL+'/unrelated'])assert.throws(()=>classify(endpoint,body({}),options),/PROVIDER_NOT_CONFIGURED/);});
test('market and ordinary HTTP remain separate from RPC methods',()=>{assert.deepEqual(classify('https://api.dexscreener.com/latest/dex/tokens/synthetic',undefined,options),{kind:'market',provider:'market',calls:1,methods:[]});assert.deepEqual(classify('https://metadata.example.invalid/x',undefined,options),{kind:'other',provider:'other',calls:1,methods:[]});});

test('null history options conservatively reserve full maximum',()=>{assert.equal(classify(url,body(op('getTransactionsForAddress',['synthetic',null])),options).methods[0].maxResults,1000);});

test('cancellation while reading actual Request rejects promptly without transport',async()=>{
 const controller=new AbortController();let stream;
 const request=new Request(url,{method:'POST',duplex:'half',body:new ReadableStream({start(c){stream=c;c.enqueue(new TextEncoder().encode('{"jsonrpc":'));}})});
 const pending=inspect(request,undefined,{...options,signal:controller.signal});setTimeout(()=>controller.abort(Error('synthetic-stream-abort')),10);
 try{await assert.rejects(pending,/synthetic-stream-abort/);}finally{try{stream.close();}catch{}}
});

test('guard sends complete batch reservation before original transport',async()=>{
 const {guardedProviderFetch}=await import('../lib/scannerProviderGuard.mjs'),{scannerContext}=await import('../lib/scannerRequestContext.mjs'),order=[],ctx={lease:'synthetic',providerPolicyEnv:env,controller:new AbortController(),closed:false,store:{capacityMode:'provider',debit:async args=>{order.push(['debit',args]);return {status:'ADMITTED'};}}};
 await scannerContext.run(ctx,()=>guardedProviderFetch(async()=>{order.push(['transport']);return Response.json({result:1});},url,body([op('getTransaction'),op('getTransactionsForAddress',['synthetic',{limit:120}])])));
 assert.equal(order[0][0],'debit');assert.equal(order[0][1].p_calls,2);assert.deepEqual(order[0][1].p_methods,[{method:'getTransaction',calls:1},{method:'getTransactionsForAddress',calls:1,maxResults:120,responseType:'full'}]);assert.equal(order[1][0],'transport');
});
for(const failure of ['CAPACITY_BUDGET','CAPACITY_NOT_CONFIGURED','CAPACITY_CREDENTIAL_INVALID'])test('guard never transports capacity denial '+failure,async()=>{
 const {guardedProviderFetch}=await import('../lib/scannerProviderGuard.mjs'),{scannerContext}=await import('../lib/scannerRequestContext.mjs');let dispatched=0,debits=0;const ctx={lease:'synthetic',providerPolicyEnv:env,controller:new AbortController(),closed:false,store:{capacityMode:'provider',debit:async()=>{debits++;return {status:failure};}}};
 await assert.rejects(scannerContext.run(ctx,()=>guardedProviderFetch(async()=>dispatched++,url,body(op()))),new RegExp(failure));assert.equal(dispatched,0);assert.equal(debits,1);assert.equal(ctx.controller.signal.aborted,true);
});
test('cancellation during durable debit prohibits later successful transport',async()=>{
 const {guardedProviderFetch}=await import('../lib/scannerProviderGuard.mjs'),{scannerContext}=await import('../lib/scannerRequestContext.mjs');let dispatched=0;const controller=new AbortController(),ctx={lease:'synthetic',providerPolicyEnv:env,controller,closed:false,store:{capacityMode:'provider',debit:async()=>{controller.abort(Error('synthetic-deadline'));return {status:'ADMITTED'};}}};
 await assert.rejects(scannerContext.run(ctx,()=>guardedProviderFetch(async()=>dispatched++,url,body(op()))),/REQUEST_DEADLINE/);assert.equal(dispatched,0);
});

for(const method of ['getTransactionsForAddress','getTransfersByAddress'])for(const count of [1,2])test('Helius documented nonbatch history endpoint rejects actual array '+method+' '+count,()=>{assert.throws(()=>classify(helius,body(Array.from({length:count},()=>op(method))),options),/INVALID_RPC_BATCH/);});
test('Helius ordinary batch remains fully charged while history single object is permitted',()=>{assert.equal(classify(helius,body([op('getTransaction'),op('getTransaction')]),options).methods[0].calls,2);assert.equal(classify(helius,body(op('getTransactionsForAddress')),options).calls,1);});

test('sliding one-second capacity denial retries only after wait and a fresh debit',async()=>{
 const {guardedProviderFetch}=await import('../lib/scannerProviderGuard.mjs'),{scannerContext}=await import('../lib/scannerRequestContext.mjs'),order=[],started=performance.now();let debits=0;const ctx={lease:'synthetic',providerPolicyEnv:env,controller:new AbortController(),closed:false,store:{capacityMode:'provider',debit:async a=>{order.push({type:'debit',methods:a.p_methods});return ++debits===1?{status:'CAPACITY_RATE_LIMIT',retryAfter:1,quotaWindowSeconds:1,quotaScope:'provider_rate:das'}:{status:'ADMITTED'};}}};
 await scannerContext.run(ctx,()=>guardedProviderFetch(async()=>{order.push({type:'transport'});return Response.json({});},url,body(op())));assert.deepEqual(order.map(x=>x.type),['debit','debit','transport']);assert.deepEqual(order[0].methods,order[1].methods);assert.ok(performance.now()-started>=950);
});
for(const window of [10,60,3600])test('long sliding capacity window with one-second expiry is not a burst retry '+window,async()=>{
 const {guardedProviderFetch}=await import('../lib/scannerProviderGuard.mjs'),{scannerContext}=await import('../lib/scannerRequestContext.mjs');let debits=0,dispatched=0;const ctx={lease:'synthetic',providerPolicyEnv:env,controller:new AbortController(),closed:false,store:{capacityMode:'provider',debit:async()=>{debits++;return {status:'CAPACITY_RATE_LIMIT',retryAfter:1,quotaWindowSeconds:window};}}};await assert.rejects(scannerContext.run(ctx,()=>guardedProviderFetch(async()=>dispatched++,url,body(op()))),/CAPACITY_RATE_LIMIT/);assert.equal(debits,1);assert.equal(dispatched,0);
});
test('hard cancellation interrupts sliding-rate wait before next debit or dispatch',async()=>{
 const {guardedProviderFetch}=await import('../lib/scannerProviderGuard.mjs'),{scannerContext}=await import('../lib/scannerRequestContext.mjs');let debits=0,dispatched=0;const controller=new AbortController(),ctx={lease:'synthetic',providerPolicyEnv:env,controller,closed:false,store:{capacityMode:'provider',debit:async()=>{debits++;setTimeout(()=>controller.abort(Error('synthetic-wait-deadline')),10);return {status:'CAPACITY_RATE_LIMIT',retryAfter:1,quotaWindowSeconds:1};}}};await assert.rejects(scannerContext.run(ctx,()=>guardedProviderFetch(async()=>dispatched++,url,body(op()))));assert.equal(debits,1);assert.equal(dispatched,0);
});
