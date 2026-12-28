import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import fs from 'node:fs';
import {PublicKey} from '@solana/web3.js';
import vm from 'node:vm';
import {createRequire} from 'node:module';
import {normalizeReferenceOperations,engineeringReferenceEnabled,readCompleteReferenceResponse,createEngineeringReferenceDownload,engineeringReferenceForm} from '../lib/engineeringReferenceDownload.mjs';
const mint='1'.repeat(32),sig='A'.repeat(88),env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',VERCEL_GIT_COMMIT_REF:'integration/glitch-app-main-20261118',GLITCH_SCANNER_CAPACITY_MODE:'provider',GLITCH_SCANNER_CAPACITY_CHANNEL:'engineering',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),VERCEL_DEPLOYMENT_ID:'dpl_fixture123456789',ALCHEMY_RPC_URL:'https://solana-mainnet.g.alchemy.com/v2/fixture-secret',HELIUS_RPC_URL:'https://mainnet.helius-rpc.com/?api-key=fixture-secret'};
const op={method:'getTransaction',params:[sig],provider:'alchemy'};
test('loader control retrieval accepts only an explicit fixed base64 header, retaining response scope',async()=>{
 const options={encoding:'base64',commitment:'finalized',dataSlice:{offset:0,length:64}};
 for(const method of ['getAccountInfo','getMultipleAccounts']){
  const target=method==='getAccountInfo'?mint:[mint];
  const operation=normalizeReferenceOperations([{method,params:[target,options]}])[0];
  assert.deepEqual(operation.params[1],options);
  let calls=0;
  const r=await createEngineeringReferenceDownload({mint,env,operations:[operation],fetchImpl:async(url,init)=>{
   calls++;const body=JSON.parse(init.body);assert.deepEqual(body.params[1].dataSlice,{offset:0,length:64});
   const account={owner:mint,executable:false,space:3000000,data:[Buffer.alloc(64).toString('base64'),'base64']};
   return Response.json({jsonrpc:'2.0',id:body.id,result:{context:{slot:123},value:method==='getAccountInfo'?account:[account]}});
  }});
  const artifact=JSON.parse(await r.text());assert.equal(calls,1);assert.deepEqual(artifact.items[0].params[1].dataSlice,{offset:0,length:64});assert.ok(artifact.totalRawBytes<1000);
  for(const bad of [{offset:1,length:64},{offset:0,length:65},{offset:0,length:-1},{offset:0,length:64,extra:true},null])assert.throws(()=>normalizeReferenceOperations([{method,params:[target,{...options,dataSlice:bad}]}]));
  assert.throws(()=>normalizeReferenceOperations([{method,params:[target,{...options,encoding:'jsonParsed'}]}]));
 }
 assert.throws(()=>normalizeReferenceOperations([{method:'getTokenSupply',params:[mint,options]}]));
});
const receipt=(id=1,signature=sig)=>JSON.stringify({jsonrpc:'2.0',id,result:{slot:123,meta:{err:null,logMessages:['x'.repeat(16000)]},transaction:{signatures:[signature]}}});
test('reference file transport is restricted to exact configured engineering preview',()=>{assert.equal(engineeringReferenceEnabled(env),true);for(const [k,v]of Object.entries({VERCEL:'0',VERCEL_ENV:'production',VERCEL_PROJECT_ID:'other',VERCEL_GIT_COMMIT_REF:'main',GLITCH_SCANNER_CAPACITY_MODE:'legacy',GLITCH_SCANNER_CAPACITY_CHANNEL:'production'}))assert.equal(engineeringReferenceEnabled({...env,[k]:v}),false);});
test('operation budget, method allowlist and caller-supplied URLs fail before transport',()=>{for(const operations of [[],Array(9).fill(op),[{...op,url:'https://attacker.invalid'}],[{...op,provider:'unconfigured'}],[{method:'sendTransaction',params:[sig]}],[{...op,params:[sig,{commitment:'processed'}]}]])assert.throws(()=>normalizeReferenceOperations(operations));assert.equal(normalizeReferenceOperations([op]).length,1);});
test('independent signature pages retain explicit before/until pagination without increasing page limit',()=>{const r=normalizeReferenceOperations([{method:'getSignaturesForAddress',params:[mint,{limit:1000,before:sig,until:sig}],provider:'helius'}])[0];assert.equal(r.params[1].limit,1000);assert.equal(r.params[1].before,sig);assert.equal(r.params[1].commitment,'finalized');assert.throws(()=>normalizeReferenceOperations([{method:r.method,params:[mint,{limit:1001}]}]));});
test('indexed raw pages are bounded and preserve their opaque provider cursor',()=>{const r=normalizeReferenceOperations([{method:'getTransactionsForAddress',params:[mint,{limit:4,paginationToken:'opaque-page-2',sortOrder:'asc'}]}])[0];assert.equal(r.params[1].paginationToken,'opaque-page-2');assert.equal(r.params[1].transactionDetails,'full');for(const options of [{limit:13},{limit:0},{limit:4,filters:{status:'failed'}},{limit:4,paginationToken:'x'.repeat(2049)}])assert.throws(()=>normalizeReferenceOperations([{method:r.method,params:[mint,options]}]));});
test('complete responses larger than the prior 8000 character tool limit survive with exact bytes and hash',async()=>{const raw=receipt(),x=await readCompleteReferenceResponse(new Response(raw),{id:1,operation:op});assert.ok(x.rawBytes>8000);assert.equal(x.rawRpcUtf8,raw);assert.equal(x.sha256,createHash('sha256').update(raw).digest('hex'));});
test('raw integer lexemes above JavaScript safe integer range are never reserialized into rounded facts',async()=>{const raw='{"jsonrpc":"2.0","id":1,"result":{"slot":123,"meta":{"err":null,"preBalances":[18446744073709551615]},"transaction":{"signatures":["'+sig+'"]}}}';const r=await readCompleteReferenceResponse(new Response(raw),{id:1,operation:op});assert.ok(r.rawRpcUtf8.includes('18446744073709551615'));assert.equal(r.rawRpcUtf8,raw);});
test('malformed, tool-truncated, wrong-id and wrong-signature receipts are rejected as whole artifacts',async()=>{for(const raw of [receipt().slice(0,8000)+'\n... [truncated — response too large]',receipt(2),receipt(1,'B'.repeat(88)),'{"jsonrpc":"2.0","id":1,"error":{"message":"fixture-secret"}}'])await assert.rejects(readCompleteReferenceResponse(new Response(raw),{id:1,operation:op}));});
test('streaming bounds cancel oversize bodies rather than accepting a partial receipt',async()=>{let cancelled=false;const stream=new ReadableStream({start(c){c.enqueue(new Uint8Array(20));c.enqueue(new Uint8Array(20));},cancel(){cancelled=true;}});await assert.rejects(readCompleteReferenceResponse(new Response(stream),{id:1,operation:op,maxBytes:30}),/BYTE_LIMIT/);assert.equal(cancelled,true);});
test('declared oversize or incomplete bodies cannot become complete references',async()=>{await assert.rejects(readCompleteReferenceResponse(new Response(receipt(),{headers:{'content-length':'2000001'}}),{id:1,operation:op}),/BYTE_LIMIT/);await assert.rejects(readCompleteReferenceResponse(new Response(receipt(),{headers:{'content-length':String(receipt().length+1)}}),{id:1,operation:op}),/CONTENT_LENGTH/);});
test('provider throttling is distinct from application admission and exposes bounded retry guidance',async()=>{await assert.rejects(readCompleteReferenceResponse(new Response('private provider error',{status:429,headers:{'retry-after':'2'}}),{id:1,operation:op}),e=>e.code==='REFERENCE_PROVIDER_THROTTLED'&&e.status===429&&e.retryAfter===2);});
test('caller cancellation cannot produce a late completed receipt or a second provider dispatch',async()=>{const c=new AbortController();let calls=0;await assert.rejects(createEngineeringReferenceDownload({mint,env,operations:[op,op],signal:c.signal,fetchImpl:async()=>{calls++;c.abort();return new Response(receipt());}}));assert.equal(calls,1);});
test('download artifact is a complete bounded file with source identity and no configuration credentials',async()=>{let calls=0;const response=await createEngineeringReferenceDownload({mint,env,operations:[op,op],fetchImpl:async(url,init)=>{calls++;return new Response(receipt(JSON.parse(init.body).id));}});assert.equal(calls,2);assert.match(response.headers.get('content-disposition'),/^attachment;/);assert.equal(response.headers.get('content-type'),'application/octet-stream');const bytes=await response.text();assert.equal(createHash('sha256').update(bytes).digest('hex'),response.headers.get('x-glitch-reference-sha256'));assert.equal(Number(response.headers.get('content-length')),Buffer.byteLength(bytes));assert.doesNotMatch(bytes,/fixture-secret|api-key|solana-mainnet\.g\.alchemy/);const a=JSON.parse(bytes);assert.equal(a.sourceSha,env.VERCEL_GIT_COMMIT_SHA);assert.equal(a.items.length,2);assert.ok(a.items.every(x=>x.rawBytes>8000));});
test('null provider results are explicit unavailable references and never manufactured transactions',async()=>{const r=await readCompleteReferenceResponse(Response.json({jsonrpc:'2.0',id:1,result:null}),{id:1,operation:op});assert.equal(r.available,false);assert.equal(JSON.parse(r.rawRpcUtf8).result,null);});
test('form is local-origin only and does not embed scripts, credentials or supplied observations',async()=>{const r=engineeringReferenceForm(mint);assert.match(r.headers.get('content-security-policy'),/form-action 'self'/);const html=await r.text();assert.match(html,/Download bounded reference artifact/);assert.doesNotMatch(html,/<script|fixture-secret/);assert.throws(()=>engineeringReferenceForm('<script>'))});
test('engineering export stays inside the existing admitted route and cannot run on production or cross-origin form submission',async()=>{
 const source=fs.readFileSync(new URL('../app/api/token-investigation/route.js',import.meta.url),'utf8');
 const {transformSync}=createRequire(import.meta.url)('next/dist/build/swc');
 const {code}=transformSync(source,{filename:'token-investigation.js',jsc:{parser:{syntax:'ecmascript'}},module:{type:'commonjs'}});
 const unusedImports=new Set(['receiptBodyOperation','genericMintOriginFacts','providerBindingAttestation','providerEndpointSelection','historicalSchedulerSourceGate','githubHistoricalQualification','scannerRequestContext','historicalWorkerAccess','progressiveContinuation','restoredArchiveProjection','intelligenceVault','dashboardEvidenceBridge','scannerProviderGuard','tokenInvestigationStore','boundedTokenInvestigation','investigationRpcTransport']);
 function fixture(runtimeEnv=env,{admissionAllowed=true}={}){
  const events=[];let admitted=false;
  const modules={
   scannerAdmission:{withScannerAdmission:async(request,handler,route)=>{
    events.push('admission');assert.equal(route,'token-investigation');
    if(!admissionAllowed)return Response.json({error:'unauthorized'},{status:401});
    admitted=true;try{return await handler(request);}finally{admitted=false;}
   }},
   engineeringReferenceDownload:{
    engineeringReferenceEnabled,
    engineeringReferenceForm:()=>assert.fail('unexpected reference form'),
    createEngineeringReferenceDownload:args=>{
     assert.equal(admitted,true,'download must execute inside the admitted callback');
     assert.equal(args.mint,mint);assert.deepEqual(JSON.parse(JSON.stringify(args.operations)),[op]);
     events.push('download');return Response.json({download:true});
    }
   }
  };
  const context={exports:{},require:specifier=>{
   const name=specifier.match(/\/([^/]+)\.mjs$/)?.[1];
   if(Object.hasOwn(modules,name))return modules[name];
   assert.ok(unusedImports.has(name),'unreviewed route dependency: '+specifier);
   return {};
  },process:{env:runtimeEnv},URL,Response,AbortController,setTimeout,clearTimeout,fetch:()=>assert.fail('network forbidden')};
  vm.runInNewContext(code,context);return {GET:context.exports.GET,events};
 }
 const url='https://preview.invalid/api/token-investigation?mint='+mint+'&reference=download-v1&operations='+encodeURIComponent(JSON.stringify([op]));
 for(const [runtimeEnv,site,admissionAllowed,status,expectedEvents] of [
  [env,'same-origin',true,200,['admission','download']],
  [{...env,VERCEL_ENV:'production'},'same-origin',true,404,['admission']],
  [env,'cross-site',true,400,['admission']],
  [env,'same-origin',false,401,['admission']]
 ]){
  const f=fixture(runtimeEnv,{admissionAllowed});
  const result=await f.GET(new Request(url,{headers:{'sec-fetch-site':site}}));
  assert.equal(result.status,status);assert.deepEqual(f.events,expectedEvents);
 }
 const f=fixture();
 assert.equal((await f.GET(new Request(url+'&providerBinding=attest-v1',{headers:{'sec-fetch-site':'same-origin'}}))).status,404);
 assert.deepEqual(f.events,[],'reserved provider-binding GET cannot become an engineering download');
});
test('atomic account references normalize one to100 unique canonical keys without mutating caller metadata',()=>{
 const targets=Array.from({length:100},(_,n)=>new PublicKey(Uint8Array.from({length:32},(_,i)=>i===31?n:0)).toBase58());
 const input={method:'getMultipleAccounts',params:[targets]},r=normalizeReferenceOperations([input])[0];
 assert.deepEqual(r.params,[[...targets],{encoding:'base64',commitment:'finalized'}]);assert.notEqual(r.params[0],targets);assert.equal(input.params.length,1);
 assert.equal(normalizeReferenceOperations([{method:r.method,params:[[mint],{encoding:'jsonParsed',commitment:'finalized'}]}])[0].params[1].encoding,'jsonParsed');
 for(const params of [[[]],[Array(101).fill(mint)],[[mint,mint]],[[42]],[['1'.repeat(44)]],[[mint],null],[[mint],{encoding:'base58'}],[[mint],{encoding:''}],[[mint],{commitment:'confirmed'}],[[mint],{commitment:null}],[[mint],{dataSlice:{offset:0,length:32}}],[[mint],{encoding:'base64'},{}]])assert.throws(()=>normalizeReferenceOperations([{method:r.method,params}]),/INVALID_REFERENCE_ACCOUNT_BATCH/);
});
test('atomic account files bind the exact requested count and finalized context while preserving unavailable accounts and native integer bytes',async()=>{
 const operation=normalizeReferenceOperations([{method:'getMultipleAccounts',params:[[mint,'So11111111111111111111111111111111111111112']]}])[0];
 const raw='{"jsonrpc":"2.0","id":1,"result":{"context":{"slot":123},"value":[{"lamports":18446744073709551615,"owner":"'+mint+'","data":["","base64"],"executable":false},null]}}';
 const result=await readCompleteReferenceResponse(new Response(raw),{id:1,operation});assert.equal(result.rawRpcUtf8,raw);assert.equal(result.sha256,createHash('sha256').update(raw).digest('hex'));assert.equal(JSON.parse(result.rawRpcUtf8).result.value[1],null);assert.equal(result.available,true);
 for(const body of [null,{context:{slot:123},value:[null]},{context:{slot:123},value:[null,null,null]},{context:{slot:-1},value:[null,null]},{context:{slot:9007199254740992},value:[null,null]},{context:{slot:'123'},value:[null,null]},{context:{},value:[null,null]},{value:[null,null]},{context:{slot:123},value:[null,42]}])await assert.rejects(readCompleteReferenceResponse(Response.json({jsonrpc:'2.0',id:1,result:body}),{id:1,operation}),/REFERENCE_ACCOUNT_BATCH_BINDING_FAILURE/);
});
test('atomic account collection remains engineering-only and preserves unchanged operation and byte budgets',async()=>{
 const operation={method:'getMultipleAccounts',params:[[mint]]};let calls=0;
 await assert.rejects(createEngineeringReferenceDownload({mint,env:{...env,VERCEL_ENV:'production'},operations:[operation],fetchImpl:async()=>{calls++;throw Error('must not dispatch');}}),/ENGINEERING_REFERENCE_UNAVAILABLE/);assert.equal(calls,0);
 const r=await createEngineeringReferenceDownload({mint,env,operations:[operation],fetchImpl:async(url,init)=>{calls++;const body=JSON.parse(init.body);assert.deepEqual(body.params,[[mint],{encoding:'base64',commitment:'finalized'}]);return Response.json({jsonrpc:'2.0',id:body.id,result:{context:{slot:123},value:[null]}});}});
 const artifact=JSON.parse(await r.text());assert.equal(calls,1);assert.equal(artifact.items.length,1);assert.equal(artifact.items[0].method,'getMultipleAccounts');assert.equal(JSON.parse(artifact.items[0].rawRpcUtf8).result.value[0],null);
 assert.throws(()=>normalizeReferenceOperations(Array(9).fill(operation)),/INVALID_REFERENCE_OPERATIONS/);
});
