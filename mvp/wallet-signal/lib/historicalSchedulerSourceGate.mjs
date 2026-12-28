import {runSourceGatedWorker} from './historicalSchedulerWorkerPermit.mjs';
const ORIGIN='https://acwmtobcbpkjfqiatyke.supabase.co';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Optional common worker gate. Default preserves the existing GitHub-only
 * runtime; alternative activation MUST enable it on an authorized successor.
 * This is not provider admission: the existing admitted worker path still runs. */
export async function historicalSchedulerSourceAllowed(env,request,{fetchImpl}={}){
 const flag=env.SCANNER_HISTORICAL_SCHEDULER_CONTROL_ENABLED;
 if(flag===undefined||flag==='0')return (request.headers.get('x-glitch-scheduler-source')||'github')==='github';
 if(flag!=='1'||![ORIGIN,ORIGIN+'/'].includes(env.SUPABASE_URL)||!env.SUPABASE_SERVICE_ROLE_KEY)return false;
 const source=request.headers.get('x-glitch-scheduler-source')||'github';
 if(!['github','supabase'].includes(source))return false;
 const id=request.headers.get('x-glitch-scheduler-attempt'),owner=request.headers.get('x-glitch-scheduler-owner');
 if(source==='supabase'&&(!UUID.test(id||'')||!UUID.test(owner||'')))return false;
 // Control RPCs precede provider admission; this fixed database-only transport
 // matches scannerQuotaStore. It must never receive a provider/dynamic URL.
 const controlFetch=fetchImpl||globalThis[Symbol.for('doom404.scanner.provider-usage.v2')]?.original||fetch;
 const controller=new AbortController();let timer;
 try{
  return await Promise.race([(async()=>{
   const response=await controlFetch(ORIGIN+'/rest/v1/rpc/scanner_historical_scheduler_gate_v1',{method:'POST',headers:{'content-type':'application/json',apikey:env.SUPABASE_SERVICE_ROLE_KEY,authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY},body:JSON.stringify({p_source:source,p_id:source==='supabase'?id:null,p_owner:source==='supabase'?owner:null}),redirect:'error',signal:controller.signal,cache:'no-store'});
   if(response.status!==200||response.redirected||!response.headers.get('content-type')?.includes('application/json'))return false;
   const reader=response.body?.getReader();if(!reader)return false;let text='',size=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32){await reader.cancel();return false;}text+=new TextDecoder().decode(value);}}finally{reader.releaseLock();}
   return text.trim()==='true';
  })(),new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(false);},2000);})]);
 }catch{return false;}finally{clearTimeout(timer);controller.abort();}
}

/** Existing worker authentication MUST have passed before this wrapper.
 * Flag absent/0 preserves legacy GitHub behavior. Flag1 requires durable v2 RPCs;
 * a missing migration fails closed and cannot fall back to the read-only gate. */
export async function withHistoricalSchedulerSource(env,request,operation,{fetchImpl,githubQualification=null}={}){
 const denied=()=>Response.json({status:'scheduler_source_not_authorized'},{status:503});
 const flag=env.SCANNER_HISTORICAL_SCHEDULER_CONTROL_ENABLED;
 if(flag===undefined||flag==='0')return await historicalSchedulerSourceAllowed(env,request)?operation():denied();
 if(flag!=='1'||![ORIGIN,ORIGIN+'/'].includes(env.SUPABASE_URL)||!env.SUPABASE_SERVICE_ROLE_KEY)return denied();
 const source=request.headers.get('x-glitch-scheduler-source')||'github';
 const attempt=request.headers.get('x-glitch-scheduler-attempt'),attemptOwner=request.headers.get('x-glitch-scheduler-owner');
 if(!['github','supabase'].includes(source)||source==='supabase'&&(!UUID.test(attempt||'')||!UUID.test(attemptOwner||''))||source==='github'&&(attempt!==null||attemptOwner!==null))return denied();
 const controlFetch=fetchImpl||globalThis[Symbol.for('doom404.scanner.provider-usage.v2')]?.original||fetch;
 const rpc=async(name,args)=>{
  if(!['scanner_body_permit_v1','scanner_s1_permit_v1','scanner_historical_scheduler_enter_v2','scanner_historical_scheduler_finish_v2','scanner_historical_scheduler_enter_github_qualification_v1','scanner_historical_scheduler_bind_github_admission_v1'].includes(name))throw Error('SOURCE_GATE_UNAVAILABLE');
  const controller=new AbortController();let timer;
  try{return await Promise.race([(async()=>{
   const response=await controlFetch(ORIGIN+'/rest/v1/rpc/'+name,{method:'POST',headers:{'content-type':'application/json',apikey:env.SUPABASE_SERVICE_ROLE_KEY,authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY},body:JSON.stringify(args),redirect:'error',signal:controller.signal,cache:'no-store'});
   if(response.status!==200||response.redirected||!response.headers.get('content-type')?.includes('application/json'))throw Error('SOURCE_GATE_UNAVAILABLE');
   const reader=response.body?.getReader();if(!reader)throw Error('SOURCE_GATE_UNAVAILABLE');let text='',size=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32){await reader.cancel();throw Error('SOURCE_GATE_UNAVAILABLE');}text+=new TextDecoder().decode(value);}}finally{reader.releaseLock();}
   if(!['true','false'].includes(text.trim()))throw Error('SOURCE_GATE_UNAVAILABLE');return text.trim()==='true';
  })(),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('SOURCE_GATE_UNAVAILABLE'));},2000);})]);}finally{clearTimeout(timer);controller.abort();}
 };
 if(githubQualification&&source!==(githubQualification.cron?'supabase':'github'))return denied();
 const cronPermit=(action,id,owner,lease=null,certain=null)=>rpc(githubQualification.receiptBodies?'scanner_body_permit_v1':'scanner_s1_permit_v1',{
  p_action:action,p_attempt:attempt,p_owner:attemptOwner,p_worker:id,p_key:owner,p_lease:lease,p_certain:certain,
  p_sha:env.VERCEL_GIT_COMMIT_SHA,p_deployment:env.VERCEL_DEPLOYMENT_ID,p_target:githubQualification.target,
  p_mint:githubQualification.policy.mints[0],p_expires:githubQualification.policy.expiresUTC
 });
 const store=githubQualification?.cron?{
  enter:({id,owner})=>cronPermit('enter',id,owner),
  finish:({id,owner,certain})=>cronPermit('finish',id,owner,null,certain)
 }:{enter:({source,id,owner,attempt,attemptOwner})=>githubQualification?rpc('scanner_historical_scheduler_enter_github_qualification_v1',{p_policy:githubQualification.policy.authorizationId,p_policy_sha256:githubQualification.policySha256,p_cohort_sha256:githubQualification.cohortSha256,p_run_id:githubQualification.runId,p_run_attempt:githubQualification.runAttempt,p_runtime_sha:env.VERCEL_GIT_COMMIT_SHA,p_deployment:env.VERCEL_DEPLOYMENT_ID,p_worker_id:id,p_worker_owner:owner}):rpc('scanner_historical_scheduler_enter_v2',{p_source:source,p_worker_id:id,p_worker_owner:owner,p_attempt:attempt,p_attempt_owner:attemptOwner}),finish:({id,owner,certain})=>rpc('scanner_historical_scheduler_finish_v2',{p_worker_id:id,p_worker_owner:owner,p_certain:certain})};
 const runOperation=permit=>{
  if(!githubQualification)return operation();
  let attemptedLease=null,binding=null;
  const bindAdmission=admissionLease=>{
   if(!UUID.test(admissionLease||'')||!UUID.test(permit?.id||'')||!UUID.test(permit?.owner||''))return Promise.resolve(false);
   if(binding)return attemptedLease===admissionLease?binding:Promise.resolve(false);
   attemptedLease=admissionLease;
   // One immutable private permit/policy/run closure; no caller-supplied RPC,
   // owner or policy parameters. Repeated calls join this outcome, never retry.
   if(githubQualification.cron){
    binding=cronPermit('bind',permit.id,permit.owner,admissionLease);
    return binding;
   }
   binding=rpc('scanner_historical_scheduler_bind_github_admission_v1',{p_policy:githubQualification.policy.authorizationId,p_run_id:githubQualification.runId,p_worker_id:permit.id,p_worker_owner:permit.owner,p_admission_lease:admissionLease});
   return binding;
  };
  return operation(Object.freeze({bindAdmission}));
 };
 const result=await runSourceGatedWorker({store,source,attempt,attemptOwner,operation:runOperation,signal:request.signal});
 return result.status==='COMPLETE'?result.response:denied();
}
