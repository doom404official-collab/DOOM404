// Disposable PostgreSQL17 plus actual admission/store/owned guard; zero network.
import pg from 'pg';import fs from 'node:fs';import assert from 'node:assert/strict';import {randomUUID,createHash} from 'node:crypto';
import {createScannerHostedEngineeringQuotaStore} from '../../lib/scannerQuotaStore.mjs';
import {createEngineeringV2ReferenceDownload} from './server-transport.mjs';
const url=new URL(process.env.SCANNER_TEST_DATABASE_URL||'');if(!['127.0.0.1','localhost'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/scanner_security_test')throw Error('ISOLATED_LOCAL_DATABASE_REQUIRED');
const admin=new pg.Client({connectionString:url.href}),service=new pg.Client({connectionString:url.href}),observer=new pg.Client({connectionString:url.href}),racer=new pg.Client({connectionString:url.href});await Promise.all([admin.connect(),service.connect(),observer.connect(),racer.connect()]);
const scalar=async(c,q,args=[])=>Object.values((await c.query(q,args)).rows[0])[0],hash=s=>createHash('sha256').update(s).digest('hex'),token='E'.repeat(64),sha='a'.repeat(40),deployment='dpl_localtransport12345',endpoint='https://solana-mainnet.g.alchemy.com/v2/immutable-local-fixture';
let checks=0,providerCalls=0,current,requestCounter=0;const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;};
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',VERCEL_GIT_COMMIT_REF:'integration/glitch-app-main-20261118',VERCEL_GIT_COMMIT_SHA:sha,VERCEL_DEPLOYMENT_ID:deployment,GLITCH_SCANNER_CAPACITY_MODE:'provider',GLITCH_SCANNER_CAPACITY_CHANNEL:'engineering',GLITCH_SCANNER_ENGINEERING_CAPACITY_TOKEN:token,SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'local-only',ALCHEMY_RPC_URL:endpoint,GLITCH_REFERENCE_V2_ENABLED:'1'};
const savedFetch=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
 if(input!==endpoint)throw Error('AMBIENT_NETWORK_FORBIDDEN');providerCalls++;
 eq(init.redirect,'manual');const request=JSON.parse(init.body);
 const row=await scalar(observer,`select jsonb_build_object('status',a.status,'debit',d.billing_units::text) from ${current.ns}.reference_attempts a join v2h_security.capacity_debit_log d on d.id=a.debit_id where a.page=$1`,[request.id]);eq(row,{status:'RESERVED',debit:'20'},'committed reservation and debit precede transport');
 if(current.mode==='ambiguous')throw Error('LOCAL_UNKNOWN_DELIVERY');
 const raw=current.mode==='oversized'?Buffer.alloc(65537,120):current.mode==='utf8'?Buffer.from([255,0]):Buffer.from(current.mode==='rpc-error'?JSON.stringify({jsonrpc:'2.0',id:request.id,error:{code:-32000,message:'native fixture'}}):current.mode==='redirect'?'redirect evidence':JSON.stringify({jsonrpc:'2.0',id:request.id,result:{context:{slot:123+request.id},value:{accounts:[],paginationKey:current.mode==='repeated'?'same-cursor':'cursor-'+request.id}}}));
 current.lastRaw=raw;let offset=0;
 return new Response(new ReadableStream({pull(c){if(offset>=raw.length){c.close();return;}const next=Math.min(raw.length,offset+4096);c.enqueue(raw.subarray(offset,next));offset=next;},cancel(){current.cancelled=true;}},{highWaterMark:0}),{status:current.mode==='redirect'?302:200,headers:current.mode==='redirect'?{location:'https://unconfigured.invalid/forbidden'}:current.mode==='length-mismatch'?{'content-length':'1'}:{}});
};
const {makeScannerAdmission}=await import('../../lib/scannerAdmission.mjs');
const allowed=new Map([
 ['scanner_admit_engineering_v1',['v2h_admit_engineering_v1',['p_client','p_key','p_route','p_id','p_sha','p_run','p_project','p_branch','p_credential']]],
 ['scanner_finish_v2',['v2h_finish_v2',['p_id','p_credential','p_body','p_status']]],
 ['scanner_reference_v2_plan',['plan',['p_lease','p_credential','p_sha','p_deployment']]],
 ['scanner_reference_v2_reserve',['reserve',['p_lease','p_credential','p_sha','p_deployment','p_request']]],
 ['scanner_reference_v2_complete',['complete',['p_attempt','p_credential','p_sha','p_deployment','p_raw_base64','p_outcome','p_http_status','p_response_complete','p_diagnostic']]]
]);
try{
 for(const name of ['20261127074008_scanner_durable_security_v1.sql','20261127074955_scanner_owner_release_authorization.sql','20261127081939_scanner_quote_burst_budget.sql','20261129034443_scanner_provider_budget_window_metadata.sql','20261129073933_scanner_provider_capacity_allocations.sql'])await admin.query(fs.readFileSync(new URL('../../db/migrations/'+name,import.meta.url),'utf8').replaceAll('scanner_','v2h_').replaceAll('pg_advisory_xact_lock(404,2701)','pg_advisory_xact_lock(404,2798)'));
 await admin.query(fs.readFileSync(new URL('../../db/migrations/20261127085015_scanner_bounded_intelligence.sql',import.meta.url),'utf8').replaceAll('scanner_','v2h_'));
 await admin.query("insert into v2h_security.server_principals(id,credential_hash,lane,enabled,project_id,branch,candidate_sha,run_id,expires_at) values($1,$2,'engineering',true,$3,$4,$5,$6,clock_timestamp()+interval '1 hour'),($7,$8,'production',true,$3,$4,null,null,clock_timestamp()+interval '1 hour')",[randomUUID(),hash(token),env.VERCEL_PROJECT_ID,env.VERCEL_GIT_COMMIT_REF,sha,'hosted:'+deployment,randomUUID(),hash('P'.repeat(64))]);
 await admin.query('insert into v2h_security.capacity_execution_policy values(true,24,20,4,2,1,1)');
 const window=randomUUID();await admin.query("update v2h_security.provider_accounts set enabled=true,required_methods=array['getProgramAccountsV2'] where provider='alchemy'");
 await admin.query("insert into v2h_security.provider_billing_windows(id,provider,starts_at,ends_at,valid_until,total_units,baseline_used_units,production_reserved_units,engineering_max_units,verified_at,verification_source,enabled) values($1,'alchemy',clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 day',clock_timestamp()+interval '1 hour',100000,0,80000,10000,clock_timestamp()-interval '1 second','synthetic-offline-hosted-shape',true)",[window]);
 await admin.query("insert into v2h_security.provider_method_weights(window_id,method,billing_base_units,tcu_base_units,verified,verification_source,max_batch_calls) values($1,'getProgramAccountsV2',20,20,true,'synthetic-offline-hosted-shape',1)",[window]);
 await admin.query("insert into v2h_security.provider_rate_windows(window_id,window_seconds,max_requests,production_reserved_requests,engineering_max_requests,max_tcu,production_reserved_tcu,engineering_max_tcu,verified,verification_source) values($1,1,100,50,50,10000,1000,9000,true,'synthetic-offline-hosted-shape')",[window]);
 eq((await scalar(admin,'select v2h_security.activate_capacity_v1()')).status,'ACTIVE');await service.query('set role service_role');await racer.query('set role service_role');
 const store=createScannerHostedEngineeringQuotaStore({env,fetchImpl:async(input,init)=>{
  if(!input.startsWith(env.SUPABASE_URL+'/rest/v1/rpc/'))throw Error('UNCONFIGURED_QUOTA_DESTINATION');const name=new URL(input).pathname.split('/').at(-1),spec=allowed.get(name);if(!spec)throw Error('UNEXPECTED_QUOTA_METHOD');const args=JSON.parse(init.body),fn=name.startsWith('scanner_reference_v2_')?current.ns+'_'+spec[0]:spec[0];
  try{return Response.json(await scalar(service,`select public.${fn}(${spec[1].map((_,i)=>'$'+(i+1)).join(',')})`,spec[1].map(k=>args[k])));}catch{return Response.json({error:'FIXTURE_SQL_REJECTION'},{status:503});}
 }});
 const run=makeScannerAdmission({env,store,identify:()=> '1'.repeat(64),reportUsage:(handler,request)=>handler(request)});
 async function invoke(continuation=false){const request=new Request('https://preview.invalid/api/token-investigation?mint=So11111111111111111111111111111111111111112&nonce='+(++requestCounter));return run(request,()=>createEngineeringV2ReferenceDownload({env,guardedFetch:globalThis.fetch,continuation}),'token-investigation');}
 const sql=fs.readFileSync(new URL('./proposed-hosted-reservations.sql',import.meta.url),'utf8').replaceAll('scanner_security','v2h_security').replaceAll('public.scanner_debit_v2','public.v2h_debit_v2');
 for(const [index,mode] of ['success','rpc-error','ambiguous','oversized','utf8','redirect','length-mismatch','repeated'].entries()){
  const ns='fixture_reference_'+index;current={ns,mode};await admin.query(sql.replaceAll('scanner_reference_v2',ns));
  const before=providerCalls;eq((await invoke()).status,503);eq(providerCalls,before,'SQL disabled by default');
  await admin.query(`update ${ns}.reference_enabled set enabled=true,expires_at=clock_timestamp()-interval '1 second' where id`);eq((await invoke()).status,503);eq(providerCalls,before,'expired SQL activation cannot dispatch');
  await admin.query(`update ${ns}.reference_enabled set enabled=true,expires_at=clock_timestamp()+interval '1 hour' where id`);
  if(mode==='success'){
   eq((await invoke(true)).status,503);eq(providerCalls,before,'continuation cannot skip initial page');
   const first=await invoke();eq(first.status,200);const one=await first.json();eq(one.durableCompletion,'CONFIRMED');eq(one.page,1);eq(one.sha256,hash(current.lastRaw));
   eq((await invoke()).status,503);eq(providerCalls,before+1,'reload cannot automatically continue');
   const second=await invoke(true);eq(second.status,200);eq((await second.json()).page,2);eq(providerCalls,before+2);
   eq((await invoke(true)).status,503);eq(providerCalls,before+2,'permanent total two-page budget');
   eq(await scalar(observer,`select sum(billing_cu)::int from ${ns}.reference_attempts`),40);
  }else if(mode==='repeated'){
   eq((await invoke()).status,200);const r=await invoke(true);eq(r.status,503);eq((await r.json()).status,'FAILED');
  }else{
   const response=await invoke();eq(response.status,503);const artifact=await response.json();eq(artifact.durableCompletion,'CONFIRMED');eq(artifact.status,mode==='ambiguous'?'AMBIGUOUS':'FAILED');
   const native=await scalar(observer,`select jsonb_build_object('sha',raw_sha256,'bytes',encode(raw_bytes,'hex'),'complete',response_complete,'diagnostic',diagnostic) from ${ns}.reference_attempts`);
   if(mode==='ambiguous'){eq(native.sha,null);eq(native.bytes,null);}else{const expected=mode==='oversized'?current.lastRaw.subarray(0,65536):current.lastRaw;eq(native.sha,hash(expected));eq(native.bytes,expected.toString('hex'));}
   if(mode==='oversized'){eq(current.cancelled,true);eq(native.complete,false);eq(native.diagnostic,'REFERENCE_RESPONSE_BYTE_LIMIT');}
   const count=providerCalls;eq((await invoke()).status,503);eq(providerCalls,count,'failed/ambiguous requests never retry');
  }
  const rows=await scalar(observer,`select count(*)::int from ${ns}.reference_attempts`);await admin.query(`update ${ns}.reference_enabled set enabled=false where id`);eq((await invoke(true)).status,503);eq(await scalar(observer,`select count(*)::int from ${ns}.reference_attempts`),rows,'disable retains all evidence');
  await assert.rejects(service.query(`select * from ${ns}.reference_attempts`),/permission denied/);checks++;
 }
 current={ns:'fixture_reference_concurrency',mode:'success'};await admin.query(sql.replaceAll('scanner_reference_v2',current.ns));
 await admin.query(`update ${current.ns}.reference_enabled set enabled=true,expires_at=clock_timestamp()+interval '1 hour' where id`);
 const lease=randomUUID();eq((await store.admit({p_client:'2'.repeat(64),p_key:'3'.repeat(64),p_route:'token-investigation',p_id:lease})).status,'ADMITTED');
 const plan=await store.referenceV2Plan(lease),beforeDebits=await scalar(observer,'select count(*)::int from v2h_security.capacity_debit_log');
 await assert.rejects(scalar(racer,`select public.${current.ns}_plan($1,$2,$3,$4)`,[lease,'invalid',sha,deployment]),/SERVER_AUTH_REQUIRED/);checks++;
 await assert.rejects(scalar(racer,`select public.${current.ns}_plan($1,$2,$3,$4)`,[lease,token,'b'.repeat(40),deployment]),/SERVER_AUTH_REQUIRED/);checks++;
 await assert.rejects(scalar(racer,`select public.${current.ns}_plan($1,$2,$3,$4)`,[lease,token,sha,'dpl_different123456']),/SERVER_AUTH_REQUIRED/);checks++;
 const changed=structuredClone(plan.request);changed.params[1].limit=1000;
 eq((await scalar(racer,`select public.${current.ns}_reserve($1,$2,$3,$4,$5)`,[lease,token,sha,deployment,changed])).status,'STALE_OR_CHANGED_REQUEST');
 eq(await scalar(observer,'select count(*)::int from v2h_security.capacity_debit_log'),beforeDebits,'stale request never charged');
 const backends=await Promise.all([scalar(service,'select pg_backend_pid()'),scalar(racer,'select pg_backend_pid()')]);assert.notEqual(...backends);checks++;
 const results=await Promise.all([service,racer].map(c=>scalar(c,`select public.${current.ns}_reserve($1,$2,$3,$4,$5)`,[lease,token,sha,deployment,plan.request])));
 eq(results.map(x=>x.status).sort(),['NO_RETRY_OR_CONTINUATION','RESERVED']);eq(await scalar(observer,'select count(*)::int from v2h_security.capacity_debit_log'),beforeDebits+1,'one atomic debit across independent backends');
 const reserved=results.find(x=>x.status==='RESERVED');await admin.query(`update ${current.ns}.reference_enabled set enabled=false where id`);
 eq((await store.referenceV2Complete(reserved.attemptId,{rawBase64:Buffer.from('preserved after disable').toString('base64'),outcome:'failed',httpStatus:503,responseComplete:true,diagnostic:'REFERENCE_HTTP_ERROR'})).status,'FAILED');
 eq((await store.referenceV2Plan(lease)).status,'V2_DISABLED');
 for(const [fn,args] of [['plan','uuid,text,text,text'],['reserve','uuid,text,text,text,jsonb'],['complete','uuid,text,text,text,text,text,integer,boolean,text']]){
  eq(await scalar(admin,'select has_function_privilege($1,$2,$3)',['anon',`public.${current.ns}_${fn}(${args})`,'execute']),false);
  eq(await scalar(admin,'select has_function_privilege($1,$2,$3)',['authenticated',`public.${current.ns}_${fn}(${args})`,'execute']),false);
 }
 await store.finish({p_id:lease,p_status:503,p_body:null});
 console.log(JSON.stringify({status:'PASS',checks,localFixtureProviderDispatches:providerCalls,providerRequests:0,hostedChanges:0,scope:'actual hosted-shaped store/admission/owned guard/proposed SQL; local immutable response closures only'}));
}finally{globalThis.fetch=savedFetch;await Promise.all([admin.end(),service.end(),observer.end(),racer.end()]);}
