import test from 'node:test';
import assert from 'node:assert/strict';
import {githubHistoricalQualification} from '../lib/githubHistoricalQualification.mjs';
import {withHistoricalSchedulerSource} from '../lib/historicalSchedulerSourceGate.mjs';
test('Cron uses a single ticket and binds the Preview lease without GitHub labels',async()=>{
 const env={SCANNER_GITHUB_QUALIFICATION_ENABLED:'1',SCANNER_HISTORICAL_SCHEDULER_CONTROL_ENABLED:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',VERCEL_GIT_COMMIT_REF:'integration/glitch-app-main-20261118',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),VERCEL_DEPLOYMENT_ID:'dpl_test',SUPABASE_URL:'https://acwmtobcbpkjfqiatyke.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture'};
 const id=i=>'00000000-0000-0000-0000-00000000000'+i;
 const headers={'x-glitch-scheduler-source':'supabase','x-glitch-scheduler-attempt':id(1),'x-glitch-scheduler-owner':id(2),'x-glitch-scheduler-mint':'1'.repeat(32),'x-glitch-scheduler-expires':new Date(Date.now()+300000).toISOString()};
 const request=new Request('https://doom404-wallet-signal-test-doom-404.vercel.app/api/token-investigation',{method:'POST',headers});
 const q=githubHistoricalQualification(env,request);
 assert.throws(()=>githubHistoricalQualification({...env,VERCEL_ENV:'production'},request));
 assert.throws(()=>githubHistoricalQualification(env,request,{now:()=>Date.now()+300000}));
 const calls=[];
 const response=await withHistoricalSchedulerSource(env,request,async({bindAdmission})=>{
  assert.equal(await bindAdmission(id(3)),true);
  assert.equal(await bindAdmission(id(4)),false);
  return Response.json({});
 },{githubQualification:q,fetchImpl:async(url,o)=>{calls.push([url.split('/').pop(),JSON.parse(o.body)]);return Response.json(true)}});
 assert.equal(response.status,200);
 assert.deepEqual(calls.map(c=>c[1].p_action),['enter','bind','finish']);
 assert.equal(calls[1][1].p_worker,calls[0][1].p_worker);
 assert.equal(calls[1][1].p_lease,id(3));
});
