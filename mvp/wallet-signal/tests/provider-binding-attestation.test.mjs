import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createBindingReceipt,verifyBindingReceipt,bindingRuntimeIdentity,PROVIDER_BINDING_RESOLVER_SEAL,canonicalBindingRequest,BINDING_NAMESPACE,providerBindingResponse,bindingTag} from '../lib/providerBindingAttestation.mjs';
import {investigationProviderEndpoints,reliableConnectionDefaults,reliableConnectionEndpoints} from '../lib/providerEndpointSelection.mjs';
import {makeScannerAdmission} from '../lib/scannerAdmission.mjs';

const now=Date.parse('2026-12-07T09:00:00.000Z');
const body={schema:BINDING_NAMESPACE,challengeHex:'1'.repeat(64),notBeforeUTC:new Date(now-1000).toISOString(),expiresAtUTC:new Date(now+299000).toISOString()};
const key='synthetic-secret-never-real';
const helius='https://mainnet.helius-rpc.com/?api-key='+key;
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',VERCEL_GIT_COMMIT_REF:'integration/glitch-app-main-20261118',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),VERCEL_DEPLOYMENT_ID:'dpl_fixtureAttestation123',GLITCH_PROVIDER_BINDING_ATTESTATION_ENABLED:'1',SCANNER_PROGRESSIVE_CONTINUATION_ENABLED:'1',SCANNER_HISTORICAL_WORKER_ENABLED:'1',GLITCH_HISTORICAL_WORKER_TOKEN:'h'.repeat(48),GLITCH_SCANNER_CAPACITY_MODE:'provider',GLITCH_SCANNER_CAPACITY_CHANNEL:'engineering',HELIUS_RPC_URL:helius,ALCHEMY_RPC_URL:'https://solana-mainnet.g.alchemy.com/v2/synthetic-alchemy',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service-key'};
const request=(payload=body,query='providerBinding=attest-v1',token=env.GLITCH_HISTORICAL_WORKER_TOKEN)=>new Request('https://doom404-wallet-signal-fixture123-doom-404.vercel.app/api/token-investigation?'+query,{method:'POST',headers:{'content-type':'application/json','x-forwarded-for':'203.0.113.7','x-glitch-historical-worker-token':token},body:typeof payload==='string'?payload:canonicalBindingRequest(payload)});
const expectation=(receipt)=>({identity:bindingRuntimeIdentity(env),resolverSeal:PROVIDER_BINDING_RESOLVER_SEAL,request:body,heliusSlots:receipt.proofs.map(p=>({transportSlot:p.context.transportSlot,endpointClass:p.context.endpointClass,accountingProvider:p.context.accountingProvider})),nonHeliusSlots:receipt.nonHeliusSlots});

test('shared selectors preserve precedence, raw secondary inequality and ordered fallback dedupe',()=>{
 assert.deepEqual(investigationProviderEndpoints(env),{primary:env.ALCHEMY_RPC_URL,secondary:helius});
 assert.deepEqual(investigationProviderEndpoints({HELIUS_RPC_URL:helius}),{primary:helius,secondary:null});
 assert.equal(investigationProviderEndpoints({ALCHEMY_RPC_URL:'',ALCHEMY_SOLANA_ARCHIVE_RPC_URL:'archive',SOLANA_RPC_URL:'solana',HELIUS_RPC_URL:helius}).primary,'archive');
 assert.equal(investigationProviderEndpoints({SOLANA_RPC_URL:helius+' ',HELIUS_RPC_URL:helius}).secondary,helius);
 assert.equal(reliableConnectionDefaults({SOLANA_RPC_URL:'solana',ALCHEMY_RPC_URL:'alchemy'}).primary,'solana');
 assert.deepEqual(reliableConnectionEndpoints('a','b, a,b, c ,'),['a','b','c']);
});
test('pure attestation makes no IO, covers the actual fixed winning slots and exposes no key/URL',()=>{
 const previous=globalThis.fetch;globalThis.fetch=()=>assert.fail('network forbidden');
 try{
  const receipt=createBindingReceipt(env,body,{now});
  assert.deepEqual(receipt.proofs.map(p=>p.context.transportSlot),['d1.scan','s1.secondary']);
  assert.deepEqual(receipt.nonHeliusSlots.map(p=>p.transportSlot),['s1.primary','reports.default.primary']);
  const text=JSON.stringify(receipt);assert.doesNotMatch(text,/synthetic-secret-never-real|api-key|https:\/\//);
  assert.equal(receipt.proofs[0].tag,bindingTag(key,receipt.proofs[0].context));
 }finally{globalThis.fetch=previous;}
});
test('all requested identity, nonce, time and context changes invalidate proof',()=>{
 const receipt=createBindingReceipt(env,body,{now}),expected=expectation(receipt);
 let claims=0;assert.equal(verifyBindingReceipt(receipt,expected,{keyForSlot:()=>key,claim:()=>{claims++;return true;},now}).status,'MATCH_ACCEPTED_ONCE');assert.equal(claims,1);
 for(const change of [r=>r.proofs[0].tag='0'.repeat(64),r=>r.identity.deploymentId='dpl_otherIdentity000',r=>r.identity.candidateSHA='b'.repeat(40),r=>r.request.challengeHex='2'.repeat(64),r=>r.proofs[0].context.accountingProvider='alchemy',r=>r.proofs.pop(),r=>r.nonHeliusSlots.pop(),r=>r.proofs[0].context.extra='x']){
  const copy=structuredClone(receipt);change(copy);assert.throws(()=>verifyBindingReceipt(copy,expected,{keyForSlot:()=>key,claim:()=>assert.fail('must not consume invalid proof'),now}));
 }
 assert.throws(()=>verifyBindingReceipt(receipt,expected,{keyForSlot:()=>key+'wrong',claim:()=>assert.fail(),now}),/REFERENCE_MISMATCH/);
 assert.throws(()=>verifyBindingReceipt(receipt,expected,{keyForSlot:()=>key,now}),/LEDGER_REQUIRED/);
 assert.throws(()=>verifyBindingReceipt({...receipt,proofs:[]},{...expected,heliusSlots:[]},{keyForSlot:()=>key,claim:()=>true,now}),/EXPECTATION_INVALID/);
 assert.throws(()=>verifyBindingReceipt(receipt,expected,{keyForSlot:()=>key,claim:()=>Promise.resolve(true),now}),/NOT_DURABLE/);
});
test('invalid runtime, ambiguous credential, expired/noncanonical request and accounting aliases fail closed',async()=>{
 for(const overrides of [{VERCEL_ENV:'production'},{VERCEL_PROJECT_ID:'wrong'},{VERCEL_GIT_COMMIT_REF:'engineering/other'},{VERCEL_GIT_COMMIT_SHA:'invalid'},{VERCEL_DEPLOYMENT_ID:'invalid'},{VERCEL:'0'}])assert.throws(()=>createBindingReceipt({...env,...overrides},body,{now}),/RUNTIME_INVALID/);
 for(const url of [helius+'&api-key=other',helius+'&other=1',helius+'#fragment','https://mainnet.helius-rpc.com/other?api-key='+key])assert.throws(()=>createBindingReceipt({...env,HELIUS_RPC_URL:url},body,{now}));
 assert.throws(()=>createBindingReceipt({...env,ALCHEMY_RPC_URL:helius},body,{now}),/ACCOUNTING_MISMATCH/);
 assert.throws(()=>createBindingReceipt(env,body,{now:Date.parse(body.expiresAtUTC)}),/EXPIRED/);
 assert.throws(()=>createBindingReceipt(env,{...body,expiresAtUTC:new Date(now+300000).toISOString()},{now}),/WINDOW/);
 assert.throws(()=>canonicalBindingRequest({...body,extra:'x'}),/INVALID/);
 const ctx={store:{capacityMode:'provider'},capacityLane:'engineering',lease:'fixture',requestDeadlineAt:now+1000,closed:false};
 await assert.rejects(providerBindingResponse(request(JSON.stringify(body)+' '),{env,context:ctx,clock:()=>now}),/NONCANONICAL/);
 await assert.rejects(providerBindingResponse(request(body,'providerBinding=attest-v1&mint=unexpected'),{env,context:ctx,clock:()=>now}),/INVALID/);
});
test('disabled, missing admission and non-engineering lanes cannot access credential proof',async()=>{
 assert.equal((await providerBindingResponse(request(),{env:{...env,GLITCH_PROVIDER_BINDING_ATTESTATION_ENABLED:'0'},clock:()=>now})).status,404);
 for(const context of [undefined,{store:{capacityMode:'legacy'}},{store:{capacityMode:'provider'},capacityLane:'production',lease:'x',requestDeadlineAt:now+1000},{store:{capacityMode:'provider'},capacityLane:'engineering',lease:'x',requestDeadlineAt:now-1}])await assert.rejects(providerBindingResponse(request(),{env,context,clock:()=>now}),/ADMISSION_REQUIRED/);
});
test('existing admitted wrapper finishes body null, has zero debits and suppresses proof on finish failure',async()=>{
 const current=Date.now(),fresh={...body,notBeforeUTC:new Date(current-1000).toISOString(),expiresAtUTC:new Date(current+299000).toISOString()};
 for(const failFinish of [false,true]){
  const calls=[];const store={capacityMode:'provider',admit:async a=>{calls.push(['admit',a]);return {status:'ADMITTED',lease:a.p_id,deadlineMs:1000,capacityLane:'engineering'};},debit:async()=>assert.fail('debit forbidden'),finish:async a=>{calls.push(['finish',a]);if(failFinish)throw Error('synthetic-sensitive-detail');return true;}};
  const run=makeScannerAdmission({env,store,reportUsage:(handler,r)=>handler(r)});
  const r=await run(request(fresh),admitted=>providerBindingResponse(admitted,{env}),'token-investigation');
  assert.equal(r.status,failFinish?503:200);assert.deepEqual(calls.map(x=>x[0]),['admit','finish']);assert.equal(calls[1][1].p_body,null);assert.equal(calls[0][1].p_route,'token-investigation');
  const text=await r.text();assert.doesNotMatch(text,/synthetic-secret-never-real|api-key|synthetic-sensitive-detail/);
  if(!failFinish){assert.match(r.headers.get('Cache-Control'),/private.*no-store/);assert.equal(JSON.parse(text).proofs.length,2);}
 }
});
test('cached/rate/auth-denied and wrong-worker requests never enter proof handler',async()=>{
 for(const status of ['CACHED','RATE_LIMIT','SERVER_AUTH_REQUIRED']){
  const store={capacityMode:'provider',admit:async()=>({status,body:{tag:'must-not-return'},httpStatus:200}),finish:async()=>assert.fail('no admitted lease')};
  const run=makeScannerAdmission({env,store,reportUsage:(fn,r)=>fn(r)});
  const r=await run(request(),()=>assert.fail('secret handler forbidden'),'token-investigation');assert.ok(r.status>=400);assert.doesNotMatch(await r.text(),/must-not-return/);
 }
 const run=makeScannerAdmission({env,store:{admit:async()=>assert.fail('must not admit')}});
 assert.equal((await run(request(body,'providerBinding=attest-v1','wrong'),()=>assert.fail(),'token-investigation')).status,401);
});
test('real route preserves disabled/default behavior and reaches only admit/finish with no provider/network attempt',()=>{
 const code=`import assert from 'node:assert/strict';Object.assign(process.env,${JSON.stringify(env)}, {SUPABASE_URL:'https://fixture.supabase.co',GLITCH_SCANNER_ENGINEERING_CAPACITY_TOKEN:'e'.repeat(48)});let calls=[];globalThis.fetch=async(u,o)=>{calls.push({u,o});assert.ok(u==='https://fixture.supabase.co/rest/v1/rpc/scanner_admit_engineering_v1'||u==='https://fixture.supabase.co/rest/v1/rpc/scanner_finish_v2','unexpected outbound');const b=JSON.parse(o.body);return Response.json(u.endsWith('scanner_admit_engineering_v1')?{status:'ADMITTED',lease:b.p_id,deadlineMs:1000,capacityLane:'engineering'}:true);};const {POST,GET}=await import('./app/api/token-investigation/route.js');const now=Date.now(),body={schema:'${BINDING_NAMESPACE}',challengeHex:'1'.repeat(64),notBeforeUTC:new Date(now-1000).toISOString(),expiresAtUTC:new Date(now+299000).toISOString()};const request=()=>new Request('https://doom404-wallet-signal-fixture123-doom-404.vercel.app/api/token-investigation?providerBinding=attest-v1',{method:'POST',headers:{'content-type':'application/json','x-forwarded-for':'203.0.113.7','x-glitch-historical-worker-token':'h'.repeat(48)},body:JSON.stringify(body)});process.env.GLITCH_PROVIDER_BINDING_ATTESTATION_ENABLED='0';assert.equal((await POST(request())).status,404);assert.equal(calls.length,0);process.env.GLITCH_PROVIDER_BINDING_ATTESTATION_ENABLED='1';const r=await POST(request());assert.equal(r.status,200);assert.equal((await r.json()).proofs.length,2);assert.equal(calls.length,2);assert.equal(JSON.parse(calls[1].o.body).p_body,null);assert.ok(!JSON.stringify(calls).includes('synthetic-secret-never-real'));assert.equal((await GET(new Request('https://fixture.invalid/api/token-investigation?providerBinding=attest-v1&mint=11111111111111111111111111111111&run=1'))).status,404);assert.equal(calls.length,2);assert.equal((await POST(new Request('https://fixture.invalid/api/token-investigation',{method:'POST',body:'{}'}))).status,401);assert.equal((await GET(new Request('https://fixture.invalid/api/token-investigation?mint=invalid'))).status,400);assert.equal(calls.length,2);console.log('ONLY_TWO_ALLOWED_METADATA_RPCS_ZERO_PROVIDER_ATTEMPTS_ORDINARY_DENIALS_PRESERVED');`;
 const r=spawnSync(process.execPath,['--input-type=module','-e',code],{cwd:new URL('..',import.meta.url),encoding:'utf8',env:{PATH:process.env.PATH,NODE_OPTIONS:process.env.NODE_OPTIONS||''}});
 assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/ONLY_TWO_ALLOWED_METADATA_RPCS_ZERO_PROVIDER_ATTEMPTS/);assert.doesNotMatch(r.stdout,/synthetic-secret-never-real|api-key/);
});
test('owner-local atomic ledger accepts once, rejects replay and never prints reference keys',()=>{
 const directory=mkdtempSync(join(tmpdir(),'doom404-binding-test-'));
 try{
  const t=Date.now(),b={...body,notBeforeUTC:new Date(t-1000).toISOString(),expiresAtUTC:new Date(t+299000).toISOString()},receipt=createBindingReceipt(env,b,{now:t});
  const expected={...expectation(receipt),request:b};
  const receiptPath=join(directory,'receipt.json'),expectedPath=join(directory,'expected.json');
  writeFileSync(receiptPath,JSON.stringify(receipt));writeFileSync(expectedPath,JSON.stringify(expected));
  const references=Object.fromEntries(receipt.proofs.map(p=>[p.context.transportSlot,key]));
  const args=['scripts/qualification/verify-provider-binding.mjs',receiptPath,expectedPath,join(directory,'ledger')];
  const first=spawnSync(process.execPath,args,{cwd:new URL('..',import.meta.url),encoding:'utf8',input:JSON.stringify(references)});
  assert.equal(first.status,0,first.stderr);assert.equal(JSON.parse(first.stdout).status,'MATCH_ACCEPTED_ONCE');assert.doesNotMatch(first.stdout+first.stderr,/synthetic-secret-never-real|api-key/);
  const second=spawnSync(process.execPath,args,{cwd:new URL('..',import.meta.url),encoding:'utf8',input:JSON.stringify(references)});
  assert.equal(second.status,1);assert.match(second.stderr,/BINDING_CHALLENGE_ALREADY_CONSUMED/);assert.equal(second.stdout,'');
  const missing=spawnSync(process.execPath,[...args.slice(0,-1),join(directory,'other-ledger')],{cwd:new URL('..',import.meta.url),encoding:'utf8',input:'{}'});
  assert.equal(missing.status,1);assert.match(missing.stderr,/BINDING_REFERENCE_MISSING/);assert.equal(missing.stdout,'');
 }finally{rmSync(directory,{recursive:true,force:true});}
});

test('trusted joint verifier binds exactly one fresh pure observation and never downgrades it',async()=>{
 const {createHmac,createHash}=await import('node:crypto');
 const {spawn}=await import('node:child_process');
 const directory=mkdtempSync(join(tmpdir(),'doom404-joint-'));
 try{
  const t=Date.now(),b={...body,notBeforeUTC:new Date(t-1000).toISOString(),expiresAtUTC:new Date(t+299000).toISOString()};
  const receipt=createBindingReceipt(env,b,{now:t}),raw=JSON.stringify(receipt);
  const route='c'.repeat(64),token=env.GLITCH_HISTORICAL_WORKER_TOKEN;
  const expected={...expectation(receipt),request:b,runtimeRouteSHA256:route};
  const refs={...Object.fromEntries(receipt.proofs.map(p=>[p.context.transportSlot,key])),workerToken:token};
  const args=['scripts/qualification/verify-provider-binding.mjs',join(directory,'body'),join(directory,'manifest'),join(directory,'ledger')];
  const path=join(directory,'header'),full=[...args,'--runtime',path];
  const options={cwd:new URL('..',import.meta.url),encoding:'utf8',input:JSON.stringify(refs)};
  const sign=(state='pure-entry-observed',digest=route,data=raw)=>{
   const value='v1.'+state+'.'+digest;
   return value+'.'+createHmac('sha256',token).update(JSON.stringify(['DOOM404_RUNTIME_BIGINT_V1',value,createHash('sha256').update(data).digest('hex')])).digest('hex');
  };
  writeFileSync(args[1],raw);writeFileSync(args[2],JSON.stringify(expected));
  assert.equal(spawnSync(process.execPath,args,options).status,1);
  for(const bad of ['',sign()+','+sign(),sign('not-observed'),sign(undefined,'e'.repeat(64)),sign(undefined,route,'other'),sign()+'\n']){
   writeFileSync(path,bad);const r=spawnSync(process.execPath,full,options);assert.equal(r.status,1);assert.equal(r.stdout,'');
  }
  writeFileSync(path,sign());
  const expired={...b,notBeforeUTC:new Date(t-120000).toISOString(),expiresAtUTC:new Date(t-10000).toISOString()};
  const old=createBindingReceipt(env,expired,{now:t-20000}),oldRaw=JSON.stringify(old);
  writeFileSync(args[1],oldRaw);writeFileSync(args[2],JSON.stringify({...expected,request:expired}));writeFileSync(path,sign(undefined,route,oldRaw));
  assert.equal(spawnSync(process.execPath,full,options).status,1);
  writeFileSync(args[1],raw);writeFileSync(args[2],JSON.stringify(expected));writeFileSync(path,sign());
  const compete=()=>new Promise((resolve,reject)=>{
   const child=spawn(process.execPath,full,{cwd:options.cwd});let output='',error='';
   child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>error+=d);
   child.on('error',reject);child.on('close',status=>resolve({status,output,error}));child.stdin.end(options.input);
  });
  const pair=await Promise.all([compete(),compete()]);
  assert.deepEqual(pair.map(x=>x.status).sort(),[0,1]);
  assert.match(pair.find(x=>x.status).error,/ALREADY_CONSUMED/);
  const accepted=JSON.parse(pair.find(x=>!x.status).output);
  assert.equal(accepted.status,'JOINT_OBSERVATION_ACCEPTED_ONCE');assert.equal(accepted.runtimeMitigationEstablished,false);
 }finally{rmSync(directory,{recursive:true,force:true})}
});
