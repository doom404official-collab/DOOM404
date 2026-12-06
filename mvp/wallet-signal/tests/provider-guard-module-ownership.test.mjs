import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const guardUrl=new URL('../lib/scannerProviderGuard.mjs',import.meta.url).href;
const contextUrl=new URL('../lib/scannerRequestContext.mjs',import.meta.url).href;
const connectionUrl=new URL('../lib/reliableConnection.js',import.meta.url).href;
function isolated(body){
 const setup=`import assert from 'node:assert/strict';
 const a=await import(${JSON.stringify(guardUrl+'?owner=A')});
 const b=await import(${JSON.stringify(guardUrl+'?owner=B')});
 const {scannerContext}=await import(${JSON.stringify(contextUrl)});
 const ownership=Symbol.for('doom404.scanner.provider-guard.ownership.v1');
 const installation=Symbol.for('doom404.scanner.provider-guard.v1');
 const endpoint='https://solana-mainnet.g.alchemy.com/v2/synthetic-only';
 const c={lease:'synthetic-lease',controller:new AbortController(),closed:false,store:{capacityMode:'provider',debit:async()=>({status:'ADMITTED'})},providerPolicyEnv:{ALCHEMY_RPC_URL:endpoint}};
 `;
 const result=spawnSync(process.execPath,['--input-type=module'],{input:setup+body,encoding:'utf8',timeout:15000});
 assert.equal(result.status,0,result.stderr||result.stdout||String(result.error));
}
test('duplicate module recognizes first exact wrapper while every dispatch remains debited',()=>isolated(`
 let debits=0,transports=0;const waits=[];const timer=globalThis.setTimeout;
 globalThis.setTimeout=(fn,ms,...args)=>{waits.push(ms);return timer(fn,ms,...args);};
 globalThis.fetch=async(_url,init)=>{transports++;const p=JSON.parse(init.body);return Response.json({jsonrpc:'2.0',id:p.id,result:42});};
 c.store.debit=async()=>{debits++;return {status:'ADMITTED'};};
 a.installScannerProviderGuard();b.installScannerProviderGuard();
 const {createReliableConnection}=await import(${JSON.stringify(connectionUrl)});
 await scannerContext.run(c,async()=>{
  assert.equal(b.hasActiveProviderCapacityGuard(globalThis.fetch),true);
  const connection=createReliableConnection({primary:endpoint,fallbacks:'',retries:0});
  assert.deepEqual((await Promise.all([connection._rpcRequest('getBalance',[]),connection._rpcRequest('getBalance',[])])).map(x=>x.result),[42,42]);
 });
 assert.equal(debits,2);assert.equal(transports,2);assert.equal(waits.includes(300),false);
 const record=globalThis[ownership];assert.equal(Object.isFrozen(record),true);
 assert.throws(()=>{globalThis[ownership]={owns:()=>true};},TypeError);
 assert.throws(()=>Object.defineProperty(globalThis,ownership,{value:{owns:()=>true}}),TypeError);
 assert.throws(()=>{record.owns=()=>true;},TypeError);
 `));
test('custom identities and inactive admissions cannot use shared ownership',()=>isolated(`
 globalThis.fetch=async()=>{throw Error('no transport expected');};a.installScannerProviderGuard();
 const exact=globalThis.fetch;
 await scannerContext.run(c,async()=>{
  for(const custom of [(...args)=>exact(...args),exact.bind(null),new Proxy(exact,{})])assert.equal(b.hasActiveProviderCapacityGuard(custom),false);
  c.store.capacityMode='legacy';assert.equal(b.hasActiveProviderCapacityGuard(exact),false);c.store.capacityMode='provider';
  c.closed=true;assert.equal(b.hasActiveProviderCapacityGuard(exact),false);c.closed=false;
  c.denial=Error('denied');assert.equal(b.hasActiveProviderCapacityGuard(exact),false);delete c.denial;
  const lease=c.lease;c.lease='';assert.equal(b.hasActiveProviderCapacityGuard(exact),false);c.lease=lease;
  globalThis.fetch=(...args)=>exact(...args);assert.equal(a.hasActiveProviderCapacityGuard(exact),false);globalThis.fetch=exact;
  c.controller.abort();assert.equal(b.hasActiveProviderCapacityGuard(exact),false);
 });
 assert.equal(b.hasActiveProviderCapacityGuard(exact),false);
 // A deliberate reinstall cannot mutate first ownership; only its own module's
 // private fastpath recognizes the new wrapper. Other modules keep pacing.
 delete globalThis[installation];a.installScannerProviderGuard();c.controller=new AbortController();
 await scannerContext.run(c,async()=>{
  assert.equal(a.hasActiveProviderCapacityGuard(globalThis.fetch),true);
  assert.equal(b.hasActiveProviderCapacityGuard(globalThis.fetch),false);
 });
 `));
test('ordinary forged ownership and legacy installation records fail closed',()=>isolated(`
 globalThis.fetch=async()=>{throw Error('no transport expected');};
 globalThis[installation]={installed:true};
 globalThis[ownership]=Object.freeze({owns:()=>true});
 a.installScannerProviderGuard();
 await scannerContext.run(c,async()=>assert.equal(b.hasActiveProviderCapacityGuard(globalThis.fetch),false));
 delete globalThis[ownership];Object.defineProperty(globalThis,ownership,{get(){throw Error('must not invoke getter');},configurable:true});
 await scannerContext.run(c,async()=>assert.equal(b.hasActiveProviderCapacityGuard(globalThis.fetch),false));
 delete globalThis[ownership];Object.defineProperty(globalThis,ownership,{value:Object.freeze({owns(){throw Error('malformed');}}),writable:false,configurable:false});
 await scannerContext.run(c,async()=>assert.equal(b.hasActiveProviderCapacityGuard(globalThis.fetch),false));
 `));

test('cross-bundle scoped cancellation wrapper retains exact installed provider accounting ownership',()=>isolated(`
 let debits=0,transports=0;globalThis.fetch=async(_u,init)=>{transports++;const p=JSON.parse(init.body);return Response.json({jsonrpc:'2.0',id:p.id,result:42});};c.store.debit=async()=>{debits++;return {status:'ADMITTED'};};a.installScannerProviderGuard();const scoped=a.createScannerScopedFetch({signal:new AbortController().signal});
 await scannerContext.run(c,async()=>{assert.equal(b.hasActiveProviderCapacityGuard(scoped),true);assert.equal(b.hasActiveProviderCapacityGuard((...args)=>scoped(...args)),false);await scoped(endpoint,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getBalance',params:[]})});});assert.equal(debits,1);assert.equal(transports,1);
`));
for(const mode of ['denied','cancelled','legacy'])test('cross-bundle scoped wrapper preserves '+mode+' protection',()=>isolated(`
 let debits=0,transports=0;globalThis.fetch=async()=>{transports++;return Response.json({result:42});};a.installScannerProviderGuard();const controller=new AbortController(),scoped=a.createScannerScopedFetch({signal:controller.signal});c.store.debit=async()=>{debits++;return {status:${JSON.stringify(mode==='denied'?'CAPACITY_EXHAUSTED':'ADMITTED')}};};if(${JSON.stringify(mode)}==='legacy')c.store.capacityMode='legacy';if(${JSON.stringify(mode)}==='cancelled')controller.abort();await scannerContext.run(c,async()=>{assert.equal(b.hasActiveProviderCapacityGuard(scoped),${mode!=='legacy'});const op=()=>scoped(endpoint,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getBalance',params:[]})});if(${JSON.stringify(mode)}==='legacy')await op();else if(${JSON.stringify(mode)}==='cancelled')assert.throws(op,{name:'AbortError'});else await assert.rejects(op);});assert.equal(transports,${mode==='legacy'?1:0});assert.equal(debits,${mode==='cancelled'?0:1});
`));
test('framework outer wrapper does not replace the exact metered scoped dispatch',()=>isolated(`
 let debits=0,transports=0;globalThis.fetch=async(_u,init)=>{transports++;const p=JSON.parse(init.body);return Response.json({jsonrpc:'2.0',id:p.id,result:42});};c.store.debit=async()=>{debits++;return {status:'ADMITTED'};};a.installScannerProviderGuard();const exact=globalThis.fetch;globalThis.fetch=(...args)=>exact(...args);const scoped=a.createScannerScopedFetch();await scannerContext.run(c,async()=>{assert.equal(b.hasActiveProviderCapacityGuard(globalThis.fetch),false);assert.equal(b.hasActiveProviderCapacityGuard(scoped),true);await scoped(endpoint,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getBalance',params:[]})});});assert.equal(debits,1);assert.equal(transports,1);
`));
for(const order of ['usage_before_guard','usage_after_guard'])test('framework wrapper preserves one debit and one telemetry count: '+order,()=>isolated(`
 let debits=0,transports=0;globalThis.fetch=async(_u,init)=>{transports++;const p=JSON.parse(init.body);return Response.json({jsonrpc:'2.0',id:p.id,result:42});};c.store.debit=async()=>{debits++;return {status:'ADMITTED'};};
 ${order==='usage_before_guard'?`const usage=await import(${JSON.stringify(new URL('../lib/providerUsage.mjs',import.meta.url).href)});a.installScannerProviderGuard();`:`a.installScannerProviderGuard();const usage=await import(${JSON.stringify(new URL('../lib/providerUsage.mjs',import.meta.url).href)});`}
 const telemetry=globalThis.fetch;globalThis.fetch=(...args)=>telemetry(...args);const {createReliableConnection}=await import(${JSON.stringify(connectionUrl)});await scannerContext.run(c,async()=>{const response=await usage.withProviderUsage(async()=>{const result=await createReliableConnection({primary:endpoint,fallbacks:'',retries:0})._rpcRequest('getBalance',[]);assert.equal(result.result,42);return Response.json({ok:true});},new Request('https://scanner.example/api/token-current'));assert.equal(response.headers.get('X-Glitch-Rpc-Requests'),'1');assert.equal(response.headers.get('X-Glitch-Rpc-Calls'),'1');});assert.equal(debits,1);assert.equal(transports,1);
`));

test('actual Next fetch patch retains metered dispatch and V2 uses only the immutable scoped factory',()=>isolated(`
 let debits=0,transports=0,plans=0;
 globalThis.fetch=async(_url,init)=>{transports++;const q=JSON.parse(init.body);return Response.json({jsonrpc:'2.0',id:q.id,result:q.method==='getProgramAccountsV2'?{context:{slot:123},value:{accounts:[],paginationKey:null}}:null});};
 c.store.debit=async()=>{debits++;return {status:'ADMITTED'};};a.installScannerProviderGuard();
 const {createRequire}=await import('node:module');
 const {AsyncLocalStorage}=await import('node:async_hooks');
 const require=createRequire(${JSON.stringify(new URL('../package.json',import.meta.url).href)});
 require('next/dist/server/lib/patch-fetch.js').patchFetch({workAsyncStorage:new AsyncLocalStorage(),workUnitAsyncStorage:new AsyncLocalStorage()});
 const env={...c.providerPolicyEnv,GLITCH_SCANNER_CAPACITY_MODE:'provider',VERCEL:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',VERCEL_GIT_COMMIT_REF:'integration/glitch-app-main-20261118',GLITCH_SCANNER_CAPACITY_CHANNEL:'engineering',GLITCH_REFERENCE_V2_ENABLED:'1'};
 c.providerPolicyEnv=env;c.store.referenceV2Plan=async()=>{plans++;return {status:'V2_DISABLED'};};c.store.referenceV2Reserve=()=>{throw Error('NO_RESERVATION');};c.store.referenceV2Complete=()=>{throw Error('NO_COMPLETION');};
 const {createV2ReferenceTransport}=await import(${JSON.stringify(new URL('../qualification/reference-v2/server-transport.mjs',import.meta.url).href)});
 await scannerContext.run(c,async()=>{
  assert.equal(b.hasActiveProviderCapacityGuard(globalThis.fetch),false);
  await assert.rejects(createV2ReferenceTransport({env,guardedFetch:globalThis.fetch})(),/ENGINEERING_REFERENCE_V2_UNADMITTED/);
  assert.equal(plans,0);
  const scoped=a.createScannerScopedFetch({signal:c.controller.signal});assert.equal(b.hasActiveProviderCapacityGuard(scoped),true);
  await assert.rejects(createV2ReferenceTransport({env,guardedFetch:scoped})(),/V2_DISABLED/);
  assert.equal(plans,1);assert.equal(debits,0);assert.equal(transports,0);
  const {createHash}=await import('node:crypto');const digest=x=>createHash('sha256').update(x).digest('hex');
  const request={jsonrpc:'2.0',id:1,method:'getProgramAccountsV2',params:['TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',{encoding:'base64',commitment:'finalized',withContext:true,dataSlice:{offset:0,length:0},filters:[{dataSize:202},{memcmp:{offset:45,bytes:'2'}},{memcmp:{offset:0,bytes:'VtB5Wyk'}},{memcmp:{offset:165,bytes:'2'}}],limit:32}]};
  const frameHash='dc04e6d74b6e4c78a1cfea269cb65b62a1b128239c63e3bccceb4790fa02506f';let reservations=0,completions=0;
  c.store.referenceV2Plan=async()=>({status:'PLANNED',frameHash,page:1,request,priorPages:[]});
  c.store.referenceV2Reserve=async(lease,actual)=>{assert.equal(lease,c.lease);assert.deepEqual(actual,request);reservations++;return {status:'RESERVED',request,page:1,billingCU:20,attemptId:'offline-attempt',debitId:1};};
  c.store.referenceV2Complete=async(attempt,record)=>{assert.equal(attempt,'offline-attempt');assert.equal(record.outcome,'accepted');assert.equal(record.responseComplete,true);completions++;return {status:'ACCEPTED',rawSha256:digest(Buffer.from(record.rawBase64,'base64')),debitId:1};};
  const accepted=await createV2ReferenceTransport({env,guardedFetch:scoped})();
  assert.equal(accepted.status,'ACCEPTED');assert.equal(accepted.durableCompletion,'CONFIRMED');assert.equal(accepted.sha256,digest(Buffer.from(accepted.rawBase64,'base64')));assert.deepEqual(accepted.observationSlots,[123]);
  assert.equal(reservations,1);assert.equal(completions,1);assert.equal(debits,0);assert.equal(transports,1);
  await globalThis.fetch(endpoint,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getAccountInfo',params:['So11111111111111111111111111111111111111112']})});
 });
 assert.equal(debits,1);assert.equal(transports,2);
`));
