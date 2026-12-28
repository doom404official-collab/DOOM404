import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
import {withHistoricalSchedulerSource} from '../lib/historicalSchedulerSourceGate.mjs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const env={SCANNER_HISTORICAL_SCHEDULER_CONTROL_ENABLED:'1',SUPABASE_URL:'https://acwmtobcbpkjfqiatyke.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture-only'};
const ids={'x-glitch-scheduler-source':'supabase','x-glitch-scheduler-attempt':'00000000-0000-0000-0000-000000000001','x-glitch-scheduler-owner':'00000000-0000-0000-0000-000000000002'};
const req=headers=>new Request('https://preview.invalid/api/token-investigation',{method:'POST',headers});
function fixture(){const f={calls:[],operations:0};f.operation=async()=>{f.operations++;return Response.json({status:'idle'});};f.fetchImpl=async(u,o)=>{f.calls.push({url:u,...o});return Response.json(true);};return f;}
test('legacy GitHub retains operation result and performs no new gate reads',async()=>{const f=fixture();const r=await withHistoricalSchedulerSource({},req(),f.operation,f);assert.equal(r.status,200);assert.equal(f.calls.length,0);assert.equal(f.operations,1);});
test('legacy configuration still rejects Supabase before admitted operation',async()=>{const f=fixture();assert.equal((await withHistoricalSchedulerSource({},req(ids),f.operation,f)).status,503);assert.equal(f.operations,0);assert.equal(f.calls.length,0);});
test('durable gate binds generated worker identity to exact ticket and finalizes same ownership',async()=>{const f=fixture();assert.equal((await withHistoricalSchedulerSource(env,req(ids),f.operation,f)).status,200);assert.equal(f.operations,1);assert.equal(f.calls.length,2);const [a,b]=f.calls;assert.equal(a.url,env.SUPABASE_URL+'/rest/v1/rpc/scanner_historical_scheduler_enter_v2');assert.equal(b.url,env.SUPABASE_URL+'/rest/v1/rpc/scanner_historical_scheduler_finish_v2');const entry=JSON.parse(a.body),finish=JSON.parse(b.body);assert.equal(entry.p_attempt,ids['x-glitch-scheduler-attempt']);assert.equal(entry.p_attempt_owner,ids['x-glitch-scheduler-owner']);assert.equal(entry.p_worker_id,finish.p_worker_id);assert.equal(entry.p_worker_owner,finish.p_worker_owner);assert.equal(finish.p_certain,true);assert.ok(f.calls.every(c=>c.redirect==='error'&&c.cache==='no-store'&&c.signal));});
for(const [name,response]of [['missing RPC',()=>Response.json({}, {status:404})],['denied',()=>Response.json(false)],['redirect',()=>new Response(null,{status:307,headers:{location:'https://attacker.invalid/'}})],['oversized',()=>Response.json('x'.repeat(33))],['object',()=>Response.json({allowed:true})]])test('entry '+name+' prevents admitted operation and never falls back to v1',async()=>{const f=fixture();f.fetchImpl=async(u,o)=>{f.calls.push({url:u,...o});return response();};assert.equal((await withHistoricalSchedulerSource(env,req(ids),f.operation,f)).status,503);assert.equal(f.operations,0);assert.equal(f.calls.length,1);assert.ok(!f.calls[0].url.endsWith('_v1'));});
for(const status of [429,503])test('admission result '+status+' retains uncertain permit instead of permitting source switch',async()=>{const f=fixture();f.operation=async()=>new Response('{}',{status});assert.equal((await withHistoricalSchedulerSource(env,req(ids),f.operation,f)).status,503);assert.equal(JSON.parse(f.calls[1].body).p_certain,false);});
test('failed finalization never returns successful worker response',async()=>{const f=fixture();let calls=0;f.fetchImpl=async()=>Response.json(++calls===1);assert.equal((await withHistoricalSchedulerSource(env,req(ids),f.operation,f)).status,503);assert.equal(f.operations,1);assert.equal(calls,2);});
for(const headers of [{'x-glitch-scheduler-source':'other'},{'x-glitch-scheduler-source':'supabase'},{'x-glitch-scheduler-attempt':ids['x-glitch-scheduler-attempt']}])test('invalid source binding never reads existing server credential from a destination',async()=>{const f=fixture();assert.equal((await withHistoricalSchedulerSource(env,req(headers),f.operation,f)).status,503);assert.equal(f.calls.length,0);assert.equal(f.operations,0);});
test('untrusted origin cannot receive existing credential',async()=>{const f=fixture();assert.equal((await withHistoricalSchedulerSource({...env,SUPABASE_URL:'https://attacker.invalid'},req(ids),f.operation,f)).status,503);assert.equal(f.calls.length,0);});
test('ordinary worker route gates source, admission and permit binding before selecting work',async()=>{
 const source=await readFile(new URL('../app/api/token-investigation/route.js',import.meta.url),'utf8');
 const {transformSync}=createRequire(import.meta.url)('next/dist/build/swc');
 const {code}=transformSync(source,{filename:'token-investigation.js',jsc:{parser:{syntax:'ecmascript'}},module:{type:'commonjs'}});
 const mint='1'.repeat(32),lease='00000000-0000-0000-0000-000000000003';
 const qualification={policy:{authorizationId:'fixture-qualified-worker',mints:[mint],expiresUTC:'2027-01-01T00:00:00.000Z'},policySha256:'a'.repeat(64),runId:'fixture-run'};
 const unusedImports=new Set(['receiptBodyOperation','genericMintOriginFacts','providerEndpointSelection','restoredArchiveProjection','intelligenceVault','dashboardEvidenceBridge','scannerProviderGuard','boundedTokenInvestigation','investigationRpcTransport','engineeringReferenceDownload']);
 function fixture({authStatus=200,sourceAllowed=true,admissionAllowed=true,bindingAllowed=true,selected=false}={}){
  const events=[],operation=()=>new Request('https://preview.invalid/api/token-investigation',{method:'POST'});
  const store={
   genericOriginArchiveEnabled:false,
   nextProgressiveCandidate:async options=>{events.push('next');assert.deepEqual(options.mints,qualification.policy.mints);return selected?{mint}:null;},
   read:async value=>{events.push('read');assert.equal(value,mint);return {observation:{fixture:true}};},
   expirePriorRevision:async value=>{events.push('expire-prior');assert.equal(value,mint);},
   expireForContinuation:async value=>{events.push('expire-continuation');assert.equal(value,mint);},
   claim:async value=>{events.push('claim');assert.equal(value,mint);return {status:'cached',observation:{fixture:true}};}
  };
  const modules={
   providerBindingAttestation:{providerBindingEnabled:()=>assert.fail('ordinary worker entered attestor branch')},
   historicalWorkerAccess:{historicalWorkerAccess:()=>{events.push('auth');return authStatus;}},
   githubHistoricalQualification:{githubHistoricalQualification:()=>{events.push('qualification');return qualification;}},
   historicalSchedulerSourceGate:{withHistoricalSchedulerSource:async(runtimeEnv,request,handler,options)=>{
    events.push('source-enter');assert.equal(options.githubQualification,qualification);
    if(!sourceAllowed)return new Response(null,{status:503});
    try{return await handler({bindAdmission:async value=>{events.push('bind');assert.equal(value,lease);return bindingAllowed;}});}
    finally{events.push('source-finish');}
   }},
   scannerAdmission:{withScannerAdmission:async(request,handler,route,options)=>{
    events.push('admission');assert.equal(route,'token-investigation');assert.equal(options.providerDeadlineAt,Date.parse(qualification.policy.expiresUTC));
    return admissionAllowed?handler(request):new Response(null,{status:429});
   }},
   scannerRequestContext:{scannerContext:{getStore:()=>({lease})}},
   progressiveContinuation:{continuationDecision:()=>({eligible:true})},
   tokenInvestigationStore:{
    createTokenInvestigationStore:()=>store,
    publicTokenObservation:observation=>{events.push('projection');assert.equal(observation.fixture,true);return observation;}
   }
  };
  const context={exports:{},require:specifier=>{
   const name=specifier.match(/\/([^/]+)\.mjs$/)?.[1];
   if(Object.hasOwn(modules,name))return modules[name];
   assert.ok(unusedImports.has(name),'unreviewed route dependency: '+specifier);
   return {};
  },process:{env},URL,Response,AbortController,setTimeout,clearTimeout,fetch:()=>assert.fail('network forbidden')};
  vm.runInNewContext(code,context);return {POST:()=>context.exports.POST(operation()),events};
 }
 for(const selected of [false,true]){
  const f=fixture({selected}),response=await f.POST(),body=await response.json();
  assert.equal(response.status,200);assert.equal(body.qualificationId,qualification.policy.authorizationId);assert.equal(body.admissionLeaseId,lease);
  assert.deepEqual(f.events.slice(0,5),['auth','qualification','source-enter','admission','bind']);
  for(const event of ['next',...(selected?['read','expire-prior','expire-continuation','claim','projection']:[])])assert.ok(f.events.indexOf(event)>f.events.indexOf('bind'),event+' preceded durable admission binding');
  assert.equal(f.events.at(-1),'source-finish');
  if(selected){assert.equal(body.status,'batch_returned');assert.equal(body.batchHttpStatus,200);assert.equal(body.mint,mint);}
  else assert.equal(body.status,'idle');
 }
 for(const [options,status,events] of [
  [{authStatus:401},401,['auth']],
  [{sourceAllowed:false},503,['auth','qualification','source-enter']],
  [{admissionAllowed:false},429,['auth','qualification','source-enter','admission','source-finish']]
 ]){
  const f=fixture(options);assert.equal((await f.POST()).status,status);assert.deepEqual(f.events,events);
 }
 const f=fixture({bindingAllowed:false,selected:true});
 await assert.rejects(f.POST(),/GITHUB_ADMISSION_BINDING_UNAVAILABLE/);
 assert.deepEqual(f.events,['auth','qualification','source-enter','admission','bind','source-finish']);
});
