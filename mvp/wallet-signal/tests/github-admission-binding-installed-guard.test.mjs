import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const code=String.raw`
import assert from 'node:assert/strict';
const mode=process.env.FIXTURE_BINDING_MODE,events=[],bindings=new Map(),origin='https://acwmtobcbpkjfqiatyke.supabase.co',endpoint='https://solana-mainnet.g.alchemy.com/v2/fixture';
let entered,lease,bindCalls=0,providerCalls=0;
globalThis.fetch=async(url,init)=>{
 if(url===endpoint){events.push('provider');providerCalls++;assert.equal(bindings.get(entered.p_worker_id),lease);return Response.json({result:0});}
 assert.ok(url.startsWith(origin+'/rest/v1/rpc/'),'only fixed database/provider fixtures allowed');
 const body=JSON.parse(init.body);
 if(url.endsWith('scanner_historical_scheduler_enter_github_qualification_v1')){events.push('enter');entered=body;return Response.json(true);}
 if(url.endsWith('scanner_historical_scheduler_bind_github_admission_v1')){
  events.push('bind');bindCalls++;assert.equal(body.p_policy,entered.p_policy);assert.equal(body.p_run_id,entered.p_run_id);assert.equal(body.p_worker_id,entered.p_worker_id);assert.equal(body.p_worker_owner,entered.p_worker_owner);assert.equal(body.p_admission_lease,lease);
  assert.deepEqual(Object.keys(body).sort(),['p_policy','p_run_id','p_worker_id','p_worker_owner','p_admission_lease'].sort());
  if(mode==='false')return Response.json(false);
  if(mode==='missing')return Response.json({}, {status:404});
  bindings.set(body.p_worker_id,body.p_admission_lease);
  if(mode==='uncertain')throw Error('fixture committed binding response lost');
  return Response.json(true);
 }
 if(url.endsWith('scanner_historical_scheduler_finish_v2')){events.push('source_finish');assert.equal(body.p_certain,mode==='success');return Response.json(mode==='success');}
 throw Error('unexpected database operation');
};
const{makeScannerAdmission}=await import('./lib/scannerAdmission.mjs');
const{scannerContext}=await import('./lib/scannerRequestContext.mjs');
const{withHistoricalSchedulerSource}=await import('./lib/historicalSchedulerSourceGate.mjs');
const token='fixture-worker'.padEnd(43,'x'),env={SCANNER_HISTORICAL_SCHEDULER_CONTROL_ENABLED:'1',SCANNER_PROGRESSIVE_CONTINUATION_ENABLED:'1',SCANNER_HISTORICAL_WORKER_ENABLED:'1',GLITCH_HISTORICAL_WORKER_TOKEN:token,SUPABASE_URL:origin,SUPABASE_SERVICE_ROLE_KEY:'fixture-only',ALCHEMY_RPC_URL:endpoint,VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),VERCEL_DEPLOYMENT_ID:'dpl_fixtureOnly12345'};
const request=new Request('https://doom404-wallet-signal-fixture123-doom-404.vercel.app/api/token-investigation',{method:'POST',body:'{}',headers:{'content-type':'application/json','x-glitch-historical-worker-token':token,'x-glitch-scheduler-source':'github'}});
const qualification={policy:{authorizationId:'00000000-0000-0000-0000-000000000001'},policySha256:'b'.repeat(64),cohortSha256:'c'.repeat(64),runId:'12345',runAttempt:1};
const admission=makeScannerAdmission({env,identify:()=> 'fixture-client',store:{capacityMode:'provider',admit:async args=>{events.push('admit');lease=args.p_id;return {status:'ADMITTED',lease,deadlineMs:60000};},debit:async()=>{events.push('debit');assert.equal(bindings.get(entered.p_worker_id),lease);return {status:'ADMITTED'};},finish:async()=>{events.push('admission_finish');return true;}},reportUsage:async(handler,req)=>handler(req)});
const response=await withHistoricalSchedulerSource(env,request,({bindAdmission})=>admission(request,async()=>{
 if(await bindAdmission(scannerContext.getStore().lease)!==true)throw Error('BINDING_NOT_CONFIRMED');
 assert.equal(await bindAdmission(lease),true);assert.equal(await bindAdmission('00000000-0000-0000-0000-000000000099'),false);
 events.push('candidate');
 if(mode==='paid_error'){await fetch(endpoint,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method:'getBalance',params:['So11111111111111111111111111111111111111112']})});throw Error('fixture runtime response lost after paid operation');}
 return Response.json({status:'idle'});
},'token-investigation'),{githubQualification:qualification});
assert.equal(bindCalls,1);assert.equal(response.status,mode==='success'?200:503);assert.ok(events.indexOf('enter')<events.indexOf('admit'));assert.ok(events.indexOf('admit')<events.indexOf('bind'));
if(['false','missing','uncertain'].includes(mode)){assert.equal(providerCalls,0);assert.equal(events.includes('candidate'),false);assert.equal(events.includes('debit'),false);}
if(mode==='paid_error'){assert.equal(providerCalls,1);assert.equal(bindings.get(entered.p_worker_id),lease);assert.ok(events.indexOf('bind')<events.indexOf('candidate'));assert.ok(events.indexOf('candidate')<events.indexOf('debit'));assert.ok(events.indexOf('debit')<events.indexOf('provider'));}
if(mode==='success'){assert.equal(bindings.get(entered.p_worker_id),lease);assert.ok(events.indexOf('bind')<events.indexOf('candidate'));}
console.log('DURABLE_BINDING_BEFORE_PROVIDER_NO_RETRY_PASS');
`;
for(const mode of ['success','false','missing','uncertain','paid_error'])test('installed guard preserves durable admission binding: '+mode,()=>{
 const result=spawnSync(process.execPath,['--input-type=module','-e',code],{cwd:new URL('..',import.meta.url),env:{...process.env,FIXTURE_BINDING_MODE:mode},encoding:'utf8'});
 assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/DURABLE_BINDING_BEFORE_PROVIDER_NO_RETRY_PASS/);
});
