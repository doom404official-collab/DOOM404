import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {scannerContext,ScannerDenied} from '../../lib/scannerRequestContext.mjs';
import {initialScanOperation,continuedScanOperation,scanHash,validateScanBody,readScanResponse,configuredScanEndpoint,registerScanCapacityScope,createScanAdmissionDebit,SCAN_PATH,SCAN_METHOD,SCAN_LIMITS} from '../../lib/engineeringScanContract.mjs';
import {classifyCapacityRequest} from '../../lib/scannerCapacityRequest.mjs';
import {installScannerProviderGuard,createScannerScopedFetch} from '../../lib/scannerProviderGuard.mjs';
import {createEngineeringScanTransport} from './server-transport.mjs';
import {createScannerHostedEngineeringQuotaStore} from '../../lib/scannerQuotaStore.mjs';

const env=()=>({VERCEL:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',VERCEL_GIT_COMMIT_REF:'integration/glitch-app-main-20261118',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),VERCEL_DEPLOYMENT_ID:'dpl_FixtureScanOnly',GLITCH_SCANNER_CAPACITY_MODE:'provider',GLITCH_SCANNER_CAPACITY_CHANNEL:'engineering',GLITCH_REFERENCE_SCAN_ENABLED:'1',HELIUS_RPC_URL:'https://mainnet.helius-rpc.com/?api-key=FIXTURE_ONLY_SECRET',ALCHEMY_RPC_URL:'https://solana-mainnet.g.alchemy.com/v2/FIXTURE_ONLY_SECRET'});
const responseBody=(changes={})=>({data:[],scan:{stoppedOn:'windowEnd',scannedTransactions:0,matchedTransactions:0,creditsCharged:10},...changes});
const jsonResponse=(body=responseBody(),status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
const binding={policyId:randomUUID(),principalId:randomUUID(),candidateSha:'a'.repeat(40),deploymentId:'dpl_FixtureScanOnly',expiresAt:new Date(Date.now()+120000).toISOString()};
function parentRecord(stratum='direct_spl',body=responseBody({paginationToken:'400000000:3',scan:{stoppedOn:'budget',scannedTransactions:10000,matchedTransactions:0,creditsCharged:20}})){
 const bytes=Buffer.from(JSON.stringify(body));
 return {...binding,stratum,page:1,bodyHash:initialScanOperation(stratum).bodyHash,outcome:'ACCEPTED',accounting:'CONFIRMED',attemptId:randomUUID(),responseHash:scanHash(bytes),rawResponseBase64:bytes.toString('base64')};
}
const code=(fn,expected)=>assert.throws(fn,e=>e instanceof ScannerDenied&&e.code===expected);
let active;
globalThis.fetch=async(input,init)=>{assert.ok(active,'No native/provider network is permitted in this qualifier');active.providerCalls++;active.requests.push({input,init});return active.transport(input,init);};
installScannerProviderGuard();
function fixture({transport=()=>jsonResponse(),reservePatch={},completeLost=false,reserveLost=false,planPatch={},atomicStatus='RESERVED',reserveDelayMs=0,guardedFetch=globalThis.fetch}={}){
 const e=env(),lease=randomUUID(),state={providerCalls:0,reserveCalls:0,completeCalls:0,genericDebitCalls:0,requests:[],records:new Map(),transport,consumed:new Set()};
 const ctx={lease,controller:new AbortController(),closed:false,denial:null,providerPolicyEnv:e,store:{capacityMode:'provider'}};
 ctx.store.debit=async()=>{state.genericDebitCalls++;throw Error('GENERIC_FALLBACK_FORBIDDEN');};
 ctx.store.scanPlan=async(_lease,{stratum,continuation})=>{
  let op=initialScanOperation(stratum),parent=null;
  if(continuation){parent=state.records.get(stratum);op=continuedScanOperation(stratum,parent,binding);}
  return {status:'PLANNED',...binding,stratum,page:continuation?2:1,rawBody:op.rawBody,bodyHash:op.bodyHash,parent,...planPatch};
 };
 ctx.store.scanReserveAndDebit=async(actualLease,op)=>{
  state.reserveCalls++;assert.equal(actualLease,lease);
  const key=op.stratum+':'+op.page;
  if(state.consumed.has(key))return {status:'PERMANENTLY_CONSUMED'};
  state.consumed.add(key);
  if(reserveDelayMs)await new Promise(resolve=>setTimeout(resolve,reserveDelayMs));
  if(reserveLost)throw Error('FIXTURE_ONLY_SECRET must never escape');
  return {status:atomicStatus,...binding,stratum:op.stratum,page:op.page,attemptId:randomUUID(),owner:randomUUID(),debitId:7000+state.reserveCalls,admissionLease:lease,bodyHash:op.bodyHash,accounting:'CONFIRMED',permanentAttempt:true,billingUnits:'20',throughputUnits:'1',billingUnit:'helius_credits',rateGroup:'das',...reservePatch};
 };
 ctx.store.scanComplete=async(attemptId,_owner,record)=>{
  state.completeCalls++;
  if(completeLost)throw Error('lost completed mutation');
  const op=JSON.parse(state.requests.at(-1)?.init.body||'{}');
  const stratum=op.address?.startsWith('Tokenkeg')?'direct_spl':'token_2022';
  if(record.outcome==='accepted'&&state.requests.length===1)state.records.set(stratum,{...binding,stratum,page:1,bodyHash:record.bodyHash,outcome:'ACCEPTED',accounting:'CONFIRMED',attemptId,responseHash:record.rawHash,rawResponseBase64:record.rawBase64});
  return {status:record.outcome.toUpperCase(),bodyHash:record.bodyHash,debitId:7000+state.reserveCalls,rawHash:record.rawHash};
 };
 const execute=createEngineeringScanTransport({env:e,guardedFetch});
 state.run=async(options={})=>{active=state;try{return await scannerContext.run(ctx,()=>execute({stratum:'direct_spl',...options}));}finally{active=null;}};
 return {e,ctx,state,execute};
}

test('exact two frozen initial requests retain bytes and original SHA-256',()=>{
 assert.equal(initialScanOperation('direct_spl').bodyHash,'49415ca86e4167c56868587b59eae7b0fe3b9231ba8413b0e8bf9a471f78fdc7');
 assert.equal(initialScanOperation('token_2022').bodyHash,'940928b763932e99a37303ca16273034707d105406969886e03bf677c6ddcd77');
 assert.equal(initialScanOperation('direct_spl').bodyBytes,432);code(()=>initialScanOperation('custom'),'SCAN_STRATUM_INVALID');
});
test('page2 derives exact returned cursor from the matching confirmed parent only',()=>{
 const p=parentRecord(),op=continuedScanOperation('direct_spl',p,binding);
 assert.equal(op.page,2);assert.equal(JSON.parse(op.rawBody).paginationToken,'400000000:3');
 const original=JSON.parse(initialScanOperation('direct_spl').rawBody),derived=JSON.parse(op.rawBody);delete derived.paginationToken;assert.deepEqual(derived,original);
 for(const patch of [{page:2},{outcome:'AMBIGUOUS'},{accounting:'UNKNOWN'},{stratum:'token_2022'},{policyId:randomUUID()},{principalId:randomUUID()},{candidateSha:'b'.repeat(40)},{deploymentId:'dpl_ForeignFixture'}])code(()=>continuedScanOperation('direct_spl',{...p,...patch},binding),'SCAN_PARENT_BINDING');
 code(()=>continuedScanOperation('direct_spl',{...p,responseHash:'0'.repeat(64)},binding),'SCAN_PARENT_RESPONSE_INTEGRITY');
 code(()=>continuedScanOperation('direct_spl',parentRecord('direct_spl',responseBody()),binding),'SCAN_CONTINUATION_UNAVAILABLE');
});
test('native REST reader retains empty budget stop as partial and never claims truth',async()=>{
 const body=responseBody({paginationToken:'400000000:3',scan:{stoppedOn:'budget',scannedTransactions:10000,matchedTransactions:0,creditsCharged:20}});
 const r=await readScanResponse(jsonResponse(body));assert.equal(r.complete,true);assert.equal(r.validated.windowExhausted,false);assert.equal(r.validated.cursor,'400000000:3');assert.equal(r.validated.independentTruth,false);assert.equal(r.validated.selectionQualified,false);
 assert.equal(validateScanBody(responseBody()).windowExhausted,true);
});
test('REST shape rejects RPC/error/count envelopes, invalid counts and cursor-stop contradictions',()=>{
 for(const body of [{jsonrpc:'2.0',id:1,result:[]},{error:'server failed'},{scan:{matchedTransactions:0}},{...responseBody(),data:['signature']},{...responseBody(),paginationToken:'unexpected'},{data:[],scan:{stoppedOn:'budget',scannedTransactions:10000,matchedTransactions:0,creditsCharged:20}},{data:[],scan:{stoppedOn:'windowEnd',scannedTransactions:10001,matchedTransactions:0,creditsCharged:20}},{data:[],scan:{stoppedOn:'windowEnd',scannedTransactions:1,matchedTransactions:1,creditsCharged:20}},{data:[],scan:{stoppedOn:'windowEnd',scannedTransactions:0,matchedTransactions:0,creditsCharged:21}}])assert.throws(()=>validateScanBody(body),ScannerDenied);
});
test('missing native receipt stays unqualified without any refetch',()=>{
 const b=responseBody({data:[{signature:'1'.repeat(64),parserStatus:'ERROR',rawTransaction:null}],scan:{stoppedOn:'windowEnd',scannedTransactions:1,matchedTransactions:1,creditsCharged:11}});
 const r=validateScanBody(b);assert.equal(r.nativeReceiptCount,0);assert.equal(r.selectionQualified,false);
});
test('configured origin reuses existing key; devnet/foreign origin/additional parameters are denied',()=>{
 const e=env();assert.equal(configuredScanEndpoint(e),'https://mainnet.helius-rpc.com/v1/parsed-events/scan?api-key=FIXTURE_ONLY_SECRET');
 for(const url of ['https://devnet.helius-rpc.com/?api-key=x','https://evil.example/?api-key=x','http://mainnet.helius-rpc.com/?api-key=x','https://mainnet.helius-rpc.com/?api-key=x&api-key=y','https://mainnet.helius-rpc.com/?api-key=x&other=y','https://user:pass@mainnet.helius-rpc.com/?api-key=x','https://mainnet.helius-rpc.com/v2/?api-key=x'])code(()=>configuredScanEndpoint({...e,HELIUS_RPC_URL:url}),'SCAN_PROVIDER_CONFIGURATION');
});
test('classifier denies direct Scan and accepts only exact scoped request; normal RPC unchanged',()=>{
 const e=env(),op=initialScanOperation('direct_spl'),href=configuredScanEndpoint(e),init={method:'POST',redirect:'manual',body:op.rawBody},parent={lease:randomUUID(),store:{capacityMode:'provider',scanReserveAndDebit:async()=>{throw Error('classification only');}},closed:false},ctx={...parent};
 ctx.store={...parent.store,debit:createScanAdmissionDebit(parent,op,binding,e)};
 code(()=>classifyCapacityRequest(href,init,{env:e,strict:true}),'SCAN_UNADMITTED_TRANSPORT');registerScanCapacityScope(ctx,op,e);
 assert.deepEqual(classifyCapacityRequest(href,init,{env:e,strict:true,scanContext:ctx}),{kind:'rpc',provider:'helius',calls:1,methods:[{method:SCAN_METHOD,calls:1}],transportKind:'engineering_scan'});
 for(const changed of [{...init,method:'GET'},{...init,redirect:'follow'},{...init,body:op.rawBody+' '}])code(()=>classifyCapacityRequest(href,changed,{env:e,strict:true,scanContext:ctx}),'SCAN_UNADMITTED_TRANSPORT');
 code(()=>classifyCapacityRequest(href,init,{env:e,strict:true,scanContext:{...ctx}}),'SCAN_UNADMITTED_TRANSPORT');ctx.closed=true;code(()=>classifyCapacityRequest(href,init,{env:e,strict:true,scanContext:ctx}),'SCAN_UNADMITTED_TRANSPORT');
 const ordinary=classifyCapacityRequest(e.HELIUS_RPC_URL,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getBalance',params:['1'.repeat(32)]})},{env:e,strict:true});assert.deepEqual(ordinary.methods,[{method:'getBalance',calls:1}]);
});
test('exact scope provenance survives independent route-bundle module instances',async()=>{
 const other=await import('../../lib/engineeringScanContract.mjs?separate-route-bundle-fixture');
 const e=env(),parent={lease:randomUUID(),closed:false,store:{capacityMode:'provider',scanReserveAndDebit:async()=>{throw Error('classification only');}}},ctx={...parent},op=other.initialScanOperation('token_2022'),href=other.configuredScanEndpoint(e),init={method:'POST',redirect:'manual',body:op.rawBody};
 ctx.store={...parent.store,debit:other.createScanAdmissionDebit(parent,op,binding,e)};
 other.registerScanCapacityScope(ctx,op,e);
 const charge=classifyCapacityRequest(href,init,{env:e,strict:true,scanContext:ctx});assert.equal(charge.transportKind,'engineering_scan');assert.deepEqual(charge.methods,[{method:SCAN_METHOD,calls:1}]);
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,Symbol.for('doom404.scanner.scan-capacity-scope.v1'));assert.equal(descriptor.writable,false);assert.equal(descriptor.configurable,false);assert.equal(Object.isFrozen(descriptor.value),true);assert.equal(Object.hasOwn(descriptor.value,'scopes'),false);ctx.closed=true;code(()=>classifyCapacityRequest(href,init,{env:e,strict:true,scanContext:ctx}),'SCAN_UNADMITTED_TRANSPORT');
});
test('ordinary admitted contexts and public registry cannot register generic debit fallback',()=>{
 const e=env(),op=initialScanOperation('direct_spl'),href=configuredScanEndpoint(e),ctx={lease:randomUUID(),closed:false,store:{capacityMode:'provider',debit:async()=>({status:'ADMITTED'})}};
 code(()=>registerScanCapacityScope(ctx,op,e),'SCAN_ATOMIC_DEBIT_SCOPE_REQUIRED');
 const registry=Object.getOwnPropertyDescriptor(globalThis,Symbol.for('doom404.scanner.scan-capacity-scope.v1')).value;
 code(()=>registry.register(ctx,{href,rawBody:op.rawBody,bodyHash:op.bodyHash}),'SCAN_ATOMIC_DEBIT_SCOPE_REQUIRED');
 code(()=>createScanAdmissionDebit(ctx,op,binding,e),'SCAN_ATOMIC_STORE_REQUIRED');
});
test('registered atomic scope rejects a replaced store/debit or admission lease',()=>{
 const e=env(),op=initialScanOperation('direct_spl'),href=configuredScanEndpoint(e),init={method:'POST',redirect:'manual',body:op.rawBody},parent={lease:randomUUID(),closed:false,store:{capacityMode:'provider',scanReserveAndDebit:async()=>{throw Error('classification only');}}},ctx={...parent};
 const debit=createScanAdmissionDebit(parent,op,binding,e);ctx.store={...parent.store,debit};registerScanCapacityScope(ctx,op,e);
 ctx.store.debit=async()=>({status:'ADMITTED'});code(()=>classifyCapacityRequest(href,init,{env:e,strict:true,scanContext:ctx}),'SCAN_UNADMITTED_TRANSPORT');ctx.store.debit=debit;
 ctx.lease=randomUUID();code(()=>classifyCapacityRequest(href,init,{env:e,strict:true,scanContext:ctx}),'SCAN_UNADMITTED_TRANSPORT');ctx.lease=parent.lease;
 ctx.store={...ctx.store};code(()=>classifyCapacityRequest(href,init,{env:e,strict:true,scanContext:ctx}),'SCAN_UNADMITTED_TRANSPORT');
});
test('response bounds preserve truncated bytes; redirect/length/type/UTF8 are explicit failures',async()=>{
 const big=new Uint8Array(SCAN_LIMITS.responseBytes+1);const over=await readScanResponse(new Response(big,{headers:{'content-type':'application/json'}}));assert.equal(over.bytes.length,SCAN_LIMITS.responseBytes);assert.equal(over.complete,false);assert.equal(over.diagnostic,'SCAN_RESPONSE_BYTE_LIMIT');
 const rows=[new Response('x',{status:302,headers:{location:'https://evil.example'}}),new Response('{}',{headers:{'content-type':'application/json','content-length':'90'}}),new Response('{}',{headers:{'content-type':'text/html'}}),new Response(new Uint8Array([255]),{headers:{'content-type':'application/json'}}),jsonResponse({error:'failed'},503)];
 const codes=['SCAN_REDIRECT_REJECTED','SCAN_CONTENT_LENGTH_MISMATCH','SCAN_CONTENT_TYPE','SCAN_RESPONSE_UTF8','SCAN_HTTP_ERROR'];
 for(let i=0;i<rows.length;i++){const r=await readScanResponse(rows[i]);assert.equal(r.diagnostic,codes[i]);assert.equal(r.validated,null);}
});
test('current stores missing new atomic interface stop before provider/debit',async()=>{
 const f=fixture();delete f.ctx.store.scanReserveAndDebit;await assert.rejects(f.state.run(),e=>e.code==='ENGINEERING_SCAN_UNADMITTED');assert.equal(f.state.providerCalls,0);assert.equal(f.state.genericDebitCalls,0);
});
test('private quota-store wiring binds existing engineering identity and only new fixed RPC names',async()=>{
 const e={...env(),SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture-service-only',GLITCH_SCANNER_ENGINEERING_CAPACITY_TOKEN:'f'.repeat(64)},calls=[],fetchImpl=async(url,init)=>{calls.push({url,args:JSON.parse(init.body)});return new Response(JSON.stringify({status:'FIXTURE'}),{headers:{'content-type':'application/json'}});};
 const disabled=createScannerHostedEngineeringQuotaStore({env:{...e,GLITCH_REFERENCE_SCAN_ENABLED:'0'},fetchImpl});assert.equal(disabled.scanReserveAndDebit,undefined);assert.equal(disabled.scanPlan,undefined);
 const store=createScannerHostedEngineeringQuotaStore({env:e,fetchImpl}),lease=randomUUID(),op=initialScanOperation('direct_spl');
 await store.scanPlan(lease,{stratum:'direct_spl',continuation:false});await store.scanReserveAndDebit(lease,{...binding,...op});await store.scanComplete(randomUUID(),randomUUID(),{bodyHash:op.bodyHash,outcome:'ambiguous',rawBase64:null,httpStatus:null,responseComplete:false,diagnostic:'SCAN_TRANSPORT_AMBIGUOUS'});
 assert.deepEqual(calls.map(x=>x.url.split('/').at(-1)),['scanner_scan_reference_plan_v1','scanner_scan_reference_reserve_v1','scanner_scan_reference_complete_v1']);
 assert.ok(calls.every(x=>x.url.startsWith(e.SUPABASE_URL+'/rest/v1/rpc/')&&x.args.p_credential===e.GLITCH_SCANNER_ENGINEERING_CAPACITY_TOKEN&&x.args.p_sha===e.VERCEL_GIT_COMMIT_SHA&&x.args.p_deployment===e.VERCEL_DEPLOYMENT_ID));assert.equal(calls[1].args.p_lease,lease);assert.equal(calls[1].args.p_policy,binding.policyId);assert.equal(calls[1].args.p_body_raw,op.rawBody);assert.equal(calls[2].args.p_outcome,'ambiguous');assert.equal(calls.some(x=>x.url.endsWith('scanner_debit_v2')),false);
});
test('disabled deployment and arbitrary fetch injection cannot reach provider',async()=>{
 const f=fixture();f.e.GLITCH_REFERENCE_SCAN_ENABLED='0';await assert.rejects(f.state.run(),e=>e.code==='ENGINEERING_SCAN_DISABLED');
 f.e.GLITCH_REFERENCE_SCAN_ENABLED='1';const injected=createEngineeringScanTransport({env:f.e,guardedFetch:async()=>{throw Error('must not run');}});await assert.rejects(scannerContext.run(f.ctx,()=>injected({stratum:'direct_spl'})),e=>e.code==='ENGINEERING_SCAN_UNADMITTED');assert.equal(f.state.providerCalls,0);
});
test('one accepted page traverses actual installed guard with permanent atomic receipt',async()=>{
 const f=fixture(),r=await f.state.run();assert.equal(r.status,'ACCEPTED');assert.equal(r.durableCompletion,'CONFIRMED');assert.equal(f.state.providerCalls,1);assert.equal(f.state.reserveCalls,1);assert.equal(f.state.genericDebitCalls,0);assert.equal(r.guardInvocations,1);assert.equal(r.maximumReservedCredits,20);assert.equal(r.unusedReserveRecycled,false);assert.equal(r.selectionQualified,false);assert.ok(!JSON.stringify(r).includes('FIXTURE_ONLY_SECRET'));assert.equal(f.state.requests[0].init.redirect,'manual');assert.equal(f.state.requests[0].init.body,initialScanOperation('direct_spl').rawBody);
 await assert.rejects(f.state.run(),e=>e.code==='SCAN_RESERVATION_UNAVAILABLE');assert.equal(f.state.providerCalls,1);assert.equal(f.state.reserveCalls,2);
});
test('invalid price, rate family, debit or lease receipt fails before provider',async()=>{
 for(const patch of [{billingUnits:'19'},{throughputUnits:'2'},{rateGroup:'rpc'},{debitId:null},{permanentAttempt:false},{accounting:'UNKNOWN'},{admissionLease:randomUUID()},{bodyHash:'0'.repeat(64)}]){const f=fixture({reservePatch:patch}),r=await f.state.run();assert.equal(f.state.providerCalls,0);assert.equal(f.state.genericDebitCalls,0);assert.equal(r.diagnostic,'SCAN_RESERVATION_BINDING');}
});
test('lost reservation result is consumed and never retried by transport',async()=>{
 const f=fixture({reserveLost:true});await assert.rejects(f.state.run(),e=>e.code==='SCAN_TRANSPORT_AMBIGUOUS'&&!e.message.includes('SECRET'));await assert.rejects(f.state.run(),e=>e.code==='SCAN_RESERVATION_UNAVAILABLE');assert.equal(f.state.providerCalls,0);assert.equal(f.state.reserveCalls,2);
});
test('atomic capacity deferral never enters guard automatic burst retry',async()=>{
 const f=fixture({atomicStatus:'CAPACITY_RATE_LIMIT'});await assert.rejects(f.state.run(),e=>e.code==='SCAN_RESERVATION_UNAVAILABLE');assert.equal(f.state.reserveCalls,1);assert.equal(f.state.providerCalls,0);
});
test('lost provider response is permanently ambiguous and cannot dispatch twice',async()=>{
 const f=fixture({transport:()=>{throw Error('SECRET-provider exception');}}),r=await f.state.run();assert.equal(r.status,'AMBIGUOUS');assert.equal(r.httpStatus,null);assert.equal(r.rawBase64,null);assert.equal(r.diagnostic,'SCAN_TRANSPORT_AMBIGUOUS');assert.ok(!JSON.stringify(r).includes('SECRET'));await assert.rejects(f.state.run());assert.equal(f.state.providerCalls,1);
});
test('HTTP failure and redirect retain original evidence without follow/retry',async()=>{
 for(const status of [302,429,503]){const f=fixture({transport:()=>new Response('private provider body',{status,headers:{'content-type':'application/json',location:'https://evil.example'}})}),r=await f.state.run();assert.equal(r.status,'FAILED');assert.equal(r.httpStatus,status);assert.equal(Buffer.from(r.rawBase64,'base64').toString(),'private provider body');assert.equal(f.state.providerCalls,1);assert.equal(f.state.requests[0].init.redirect,'manual');}
});
test('lost completion keeps persistence unknown and does not authorize continuation',async()=>{
 const f=fixture({completeLost:true}),r=await f.state.run();assert.equal(r.status,'PERSISTENCE_UNKNOWN');assert.equal(r.durableCompletion,'UNKNOWN');await assert.rejects(f.state.run({continuation:true}));assert.equal(f.state.providerCalls,1);
});
test('page2 uses only the retained exact response cursor and consumes separate permanent slot',async()=>{
 const partial=responseBody({paginationToken:'400000000:3',scan:{stoppedOn:'budget',scannedTransactions:10000,matchedTransactions:0,creditsCharged:20}});
 const f=fixture({transport:()=>f.state.providerCalls===1?jsonResponse(partial):jsonResponse()}),first=await f.state.run(),second=await f.state.run({continuation:true});assert.equal(first.scan.windowExhausted,false);assert.equal(second.page,2);assert.equal(second.status,'ACCEPTED');assert.equal(JSON.parse(f.state.requests[1].init.body).paginationToken,'400000000:3');assert.equal(second.parent.responseHash,first.responseHash);await assert.rejects(f.state.run({continuation:true}));assert.equal(f.state.providerCalls,2);
});
test('plan mutation and foreign candidate stop before durable reserve',async()=>{
 for(const patch of [{candidateSha:'b'.repeat(40)},{bodyHash:'0'.repeat(64)},{page:2},{deploymentId:'dpl_ForeignFixture'},{rawBody:'{}'}]){const f=fixture({planPatch:patch});await assert.rejects(f.state.run());assert.equal(f.state.reserveCalls,0);assert.equal(f.state.providerCalls,0);}
});
test('expired policy plans and mismatched expiry receipts cannot dispatch',async()=>{
 const f=fixture({planPatch:{expiresAt:'2026-01-01T00:00:00Z'}});await assert.rejects(f.state.run(),e=>e.code==='SCAN_AUTHORIZATION_EXPIRED');assert.equal(f.state.reserveCalls,0);assert.equal(f.state.providerCalls,0);
 const g=fixture({reservePatch:{expiresAt:'2026-01-01T00:00:00Z'}}),r=await g.state.run();assert.equal(g.state.providerCalls,0);assert.equal(r.diagnostic,'SCAN_AUTHORIZATION_EXPIRED');
});
test('narrower principal/lease/provider expiry is accepted and late reserve response cannot dispatch',async()=>{
 const f=fixture({reservePatch:{expiresAt:new Date(Date.now()+60000).toISOString()}}),r=await f.state.run();assert.equal(r.status,'ACCEPTED');assert.equal(f.state.providerCalls,1);assert.ok(Date.parse(r.expiresAt)<Date.parse(r.plannedExpiresAt));
 const g=fixture({reserveDelayMs:40,reservePatch:{expiresAt:new Date(Date.now()+10).toISOString()}}),late=await g.state.run();assert.equal(g.state.providerCalls,0);assert.equal(late.diagnostic,'SCAN_AUTHORIZATION_EXPIRED');
});
test('effective atomic expiry aborts an unfinished response and retains its captured bytes',async()=>{
 const raw=Buffer.from(JSON.stringify(responseBody()));const f=fixture({reservePatch:{expiresAt:new Date(Date.now()+60).toISOString()},transport:()=>new Response(new ReadableStream({start(c){c.enqueue(raw);}}),{headers:{'content-type':'application/json'}})}),r=await f.state.run();assert.equal(r.status,'AMBIGUOUS');assert.equal(r.responseComplete,false);assert.equal(r.diagnostic,'SCAN_ABORTED');assert.equal(Buffer.from(r.rawBase64,'base64').toString(),raw.toString());assert.equal(f.state.providerCalls,1);
});
test('expired effective cutoff is rechecked at dispatch even when its timer is still queued',async()=>{
 const guardedFetch=createScannerScopedFetch({beforeRequest(_input,init){Object.defineProperty(init,Symbol.for('doom404.scanner.indexed-rpc-trace.v1'),{enumerable:true,value:phase=>{if(phase==='quota'){const until=Date.now()+50;while(Date.now()<until){/* Deliberately hold the event loop beyond expiry. */}}}});}});
 const f=fixture({guardedFetch,reservePatch:{expiresAt:new Date(Date.now()+25).toISOString()}}),r=await f.state.run();assert.equal(f.state.reserveCalls,1);assert.equal(f.state.providerCalls,0);assert.equal(r.diagnostic,'SCAN_UNADMITTED_TRANSPORT');
});
test('post-admission debit-provenance replacement is rejected at native dispatch boundary',async()=>{
 const guardedFetch=createScannerScopedFetch({beforeRequest(_input,init){Object.defineProperty(init,Symbol.for('doom404.scanner.indexed-rpc-trace.v1'),{enumerable:true,value:phase=>{if(phase==='quota')scannerContext.getStore().store.debit=async()=>({status:'ADMITTED'});}});}});
 const f=fixture({guardedFetch}),r=await f.state.run();assert.equal(f.state.reserveCalls,1);assert.equal(f.state.providerCalls,0);assert.equal(r.diagnostic,'SCAN_UNADMITTED_TRANSPORT');
});
