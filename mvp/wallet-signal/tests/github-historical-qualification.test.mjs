import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {githubHistoricalQualification,assertGithubQualificationOperation} from '../lib/githubHistoricalQualification.mjs';
const at=Date.parse('2026-12-06T12:00:00Z'),mint='AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const policy={schemaVersion:1,authorizationId:'00000000-0000-0000-0000-000000000001',candidateSha:'a'.repeat(40),deploymentId:'dpl_fixtureOnly12345',targetUrl:'https://doom404-wallet-signal-fixture123-doom-404.vercel.app/api/token-investigation',projectId:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',branch:'integration/glitch-app-main-20261118',mints:[mint],notBeforeUTC:'2026-12-06T11:59:00Z',expiresUTC:'2026-12-06T12:09:00Z',maxTicks:2,minimumIntervalSeconds:300,maxRequestsPerTick:18};
function fixture(p=policy){const raw=JSON.stringify(p),hash=createHash('sha256').update(raw).digest('hex');return {env:{SCANNER_GITHUB_QUALIFICATION_ENABLED:'1',SCANNER_HISTORICAL_SCHEDULER_CONTROL_ENABLED:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:p.projectId,VERCEL_GIT_COMMIT_REF:p.branch,VERCEL_GIT_COMMIT_SHA:p.candidateSha,VERCEL_DEPLOYMENT_ID:p.deploymentId},request:new Request(p.targetUrl,{method:'POST',headers:{'x-glitch-scheduler-source':'github','x-glitch-github-policy-sha256':hash,'x-glitch-github-policy-base64':Buffer.from(raw).toString('base64'),'x-glitch-github-run-id':'12345','x-glitch-github-run-attempt':'1'}})};}
test('existing flag-off path is unchanged and exact qualification policy binds caller/runtime/cohort',()=>{const f=fixture();assert.equal(githubHistoricalQualification({},f.request),null);const q=githubHistoricalQualification(f.env,f.request,{now:()=>at});assert.equal(q.runId,'12345');assert.equal(q.runAttempt,1);assert.deepEqual(q.policy.mints,[mint]);assert.equal(q.cohortSha256,createHash('sha256').update(JSON.stringify([mint])).digest('hex'));assert.ok(Object.isFrozen(q.policy.mints));});
test('source gate and exact runtime cannot be selected from caller labels',()=>{const f=fixture();for(const patch of [{SCANNER_HISTORICAL_SCHEDULER_CONTROL_ENABLED:'0'},{SCANNER_GITHUB_QUALIFICATION_ENABLED:'true'},{VERCEL_ENV:'production'},{VERCEL_GIT_COMMIT_SHA:'b'.repeat(40)},{VERCEL_DEPLOYMENT_ID:'dpl_other1234567'}])assert.throws(()=>githubHistoricalQualification({...f.env,...patch},f.request,{now:()=>at}),/NOT_AUTHORIZED/);});
test('expired/notyetvalid/oversized window or expanded request/tick/cohort profile is rejected',()=>{for(const patch of [{expiresUTC:'2026-12-06T12:00:00Z'},{notBeforeUTC:'2026-12-06T12:01:00Z'},{expiresUTC:'2026-12-06T13:00:00Z'},{maxTicks:3},{minimumIntervalSeconds:1},{maxRequestsPerTick:19},{mints:[mint,mint]},{extra:'unreviewed'}]){const f=fixture({...policy,...patch});assert.throws(()=>githubHistoricalQualification(f.env,f.request,{now:()=>at}),/NOT_AUTHORIZED/);}});
test('duplicate-run attempts and unknown policy hashes cannot enter durable caller admission',()=>{const f=fixture();for(const [name,value]of [['x-glitch-github-run-attempt','2'],['x-glitch-github-run-id','bad'],['x-glitch-github-policy-sha256','b'.repeat(64)],['x-glitch-scheduler-source','supabase']]){const headers=new Headers(f.request.headers);headers.set(name,value);assert.throws(()=>githubHistoricalQualification(f.env,new Request(policy.targetUrl,{method:'POST',headers}),{now:()=>at}),/NOT_AUTHORIZED/);}});
test('only capped source-derived methods can reach the unchanged provider guard',()=>{const q=githubHistoricalQualification(fixture().env,fixture().request,{now:()=>at});for(const provider of ['alchemy','helius']){for(const method of ['getAccountInfo','getMultipleAccounts','getSignaturesForAddress','getTokenAccountsByOwner','getTokenLargestAccounts','getTransaction'])assert.doesNotThrow(()=>assertGithubQualificationOperation(q,method,[],provider,{now:()=>at}));for(const [transactionDetails,limit]of [['full',12],['signatures',100]])assert.doesNotThrow(()=>assertGithubQualificationOperation(q,'getTransactionsForAddress',[mint,{transactionDetails,limit}],provider,{now:()=>at}));}for(const [method,params,provider]of [['getProgramAccounts',[],'helius'],['getTransaction',[],'configured_rpc'],['getTransactionsForAddress',[mint,{limit:1000}],'helius'],['getTransactionsForAddress',[mint,{limit:13,transactionDetails:'full'}],'alchemy']])assert.throws(()=>assertGithubQualificationOperation(q,method,params,provider,{now:()=>at}),/RPC_PROFILE/);});

test('provider work cannot begin outside the sealed authorization window',()=>{const f=fixture(),q=githubHistoricalQualification(f.env,f.request,{now:()=>at});for(const time of [Date.parse(policy.notBeforeUTC)-1,Date.parse(policy.expiresUTC)])assert.throws(()=>assertGithubQualificationOperation(q,'getTransaction',[],'alchemy',{now:()=>time}),/WINDOW_ENDED/);});

test('policy can be sealed after deployment without a self-referential environment snapshot',()=>{
 const f=fixture();
 const env=Object.freeze({...f.env,SCANNER_GITHUB_QUALIFICATION_POLICY:JSON.stringify({...policy,deploymentId:'dpl_previousSnapshot'})});
 const q=githubHistoricalQualification(env,f.request,{now:()=>at});
 assert.equal(q.policy.deploymentId,env.VERCEL_DEPLOYMENT_ID);
 assert.notEqual(q.policy.deploymentId,JSON.parse(env.SCANNER_GITHUB_QUALIFICATION_POLICY).deploymentId);
 const withoutRaw={...env};delete withoutRaw.SCANNER_GITHUB_QUALIFICATION_POLICY;
 assert.equal(githubHistoricalQualification(Object.freeze(withoutRaw),f.request,{now:()=>at}).policySha256,q.policySha256);
});

test('caller policy header requires bounded canonical base64 and fatal UTF8',()=>{
 const f=fixture(),canonical=f.request.headers.get('x-glitch-github-policy-base64');
 for(const value of [null,'!!!!',canonical+'=',Buffer.from([0xff,0xfe]).toString('base64'),Buffer.alloc(4097,32).toString('base64'),Buffer.from('\ufeff'+JSON.stringify(policy)).toString('base64')]){
  const headers=new Headers(f.request.headers);if(value===null)headers.delete('x-glitch-github-policy-base64');else headers.set('x-glitch-github-policy-base64',value);
  assert.throws(()=>githubHistoricalQualification(f.env,new Request(policy.targetUrl,{method:'POST',headers}),{now:()=>at}),/^Error: GITHUB_QUALIFICATION_NOT_AUTHORIZED$/);
 }
 const exactBytes=JSON.stringify(policy).padEnd(4096,' '),atLimit=new Headers(f.request.headers);
 atLimit.set('x-glitch-github-policy-base64',Buffer.from(exactBytes).toString('base64'));atLimit.set('x-glitch-github-policy-sha256',createHash('sha256').update(exactBytes).digest('hex'));
 assert.equal(githubHistoricalQualification(f.env,new Request(policy.targetUrl,{method:'POST',headers:atLimit}),{now:()=>at}).policySha256,atLimit.get('x-glitch-github-policy-sha256'));
 const headers=new Headers(f.request.headers);headers.set('x-glitch-github-policy-base64',Buffer.from(JSON.stringify(policy)+' ').toString('base64'));
 assert.throws(()=>githubHistoricalQualification(f.env,new Request(policy.targetUrl,{method:'POST',headers}),{now:()=>at}),/NOT_AUTHORIZED/,'raw bytes cannot change beneath the sealed policy hash');
});

test('well-formed caller policy never grants execution without the existing immutable database seal',async()=>{
 const {withHistoricalSchedulerSource}=await import('../lib/historicalSchedulerSourceGate.mjs');
 const approved=fixture(),approvedHash=approved.request.headers.get('x-glitch-github-policy-sha256');
 const unapproved=fixture({...policy,authorizationId:'00000000-0000-0000-0000-000000000002'});
 const qualification=githubHistoricalQualification(unapproved.env,unapproved.request,{now:()=>at});
 let sourceEntries=0,admissionsOrProviders=0;
 const response=await withHistoricalSchedulerSource({...unapproved.env,SUPABASE_URL:'https://acwmtobcbpkjfqiatyke.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture-only'},unapproved.request,()=>{admissionsOrProviders++;throw Error('must not enter provider admission');},{githubQualification:qualification,fetchImpl:async(url,init)=>{
  sourceEntries++;assert.ok(url.endsWith('/scanner_historical_scheduler_enter_github_qualification_v1'));
  const entry=JSON.parse(init.body);assert.equal(entry.p_policy,qualification.policy.authorizationId);assert.equal(entry.p_runtime_sha,policy.candidateSha);assert.equal(entry.p_deployment,policy.deploymentId);
  return Response.json(entry.p_policy_sha256===approvedHash);
 }});
 assert.equal(response.status,503);assert.equal(sourceEntries,1);assert.equal(admissionsOrProviders,0);
});
