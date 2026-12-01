// This suite can mutate ONLY a disposable loopback PostgreSQL fixture database.
import pg from 'pg';import assert from 'node:assert/strict';import fs from 'node:fs';import {randomUUID,createHash} from 'node:crypto';
const url=new URL(process.env.SCANNER_TEST_DATABASE_URL||'');if(!['127.0.0.1','localhost'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/scanner_security_test')throw Error('ISOLATED_LOCAL_DATABASE_REQUIRED');
const admin=new pg.Client({connectionString:url.toString()}),a=new pg.Client({connectionString:url.toString()}),b=new pg.Client({connectionString:url.toString()});await Promise.all([admin.connect(),a.connect(),b.connect()]);
const schema='capacity_test_security',prodToken='P'.repeat(64),engToken='E'.repeat(64),hash=s=>createHash('sha256').update(s).digest('hex'),sha='a'.repeat(40),project='prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',branch='integration/glitch-app-main-20261118',prod=randomUUID(),eng=randomUUID(),alchemy=randomUUID(),helius=randomUUID();
let checks=0;const eq=(x,y,message)=>{assert.deepEqual(x,y,message);checks++;};const scalar=async(c,sql,args=[])=>Object.values((await c.query(sql,args)).rows[0])[0];
const admitProd=(id,key='1'.repeat(64),token=prodToken,environment='preview')=>scalar(a,'select public.capacity_test_admit_v3($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', ['2'.repeat(64),key,'creator',id,environment,sha,'dpl_capacityfixture123456',project,branch,token]);
const admitEng=(id,key='1'.repeat(64),token=engToken,candidate=sha,run='900-1')=>scalar(a,'select public.capacity_test_admit_engineering_v1($1,$2,$3,$4,$5,$6,$7,$8,$9)', ['2'.repeat(64),key,'creator',id,candidate,run,project,branch,token]);
const debit=(client,id,provider,methods,token=engToken)=>scalar(client,'select public.capacity_test_debit_v2($1,$2,$3,$4,$5)',[id,'rpc',provider,JSON.stringify(methods),token]);
const finish=(id,token,body=null)=>scalar(a,'select public.capacity_test_finish_v2($1,$2,$3,$4)',[id,token,body,200]);
try{
 // Docker CI may name its bootstrap superuser scanner_fixture; emulate the fixed Vault owner only in this guarded disposable database.
 await admin.query("do $$begin if not exists(select 1 from pg_roles where rolname='postgres') then create role postgres superuser nologin;end if;end$$");
 await admin.query("do $$begin if not exists(select 1 from pg_roles where rolname='anon') then create role anon;end if;if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated;end if;if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls;end if;end$$");
 for(const file of ['20261127074008_scanner_durable_security_v1.sql','20261127074955_scanner_owner_release_authorization.sql','20261127081939_scanner_quote_burst_budget.sql','20261129034443_scanner_provider_budget_window_metadata.sql','20261129073933_scanner_provider_capacity_allocations.sql']){
  const sql=fs.readFileSync(new URL('../../db/migrations/'+file,import.meta.url),'utf8').replaceAll('scanner_','capacity_test_').replaceAll('pg_advisory_xact_lock(404,2701)','pg_advisory_xact_lock(404,2790)');await admin.query(sql);
 }
 await Promise.all([a.query('set role service_role'),b.query('set role service_role')]);
 eq(await scalar(admin,`select active from ${schema}.capacity_state`),false,'migration must not activate automatically');
 eq((await admitEng(randomUUID())).status,'CAPACITY_NOT_ACTIVE');
 eq((await scalar(admin,`select ${schema}.activate_capacity_v1()`)).status,'CAPACITY_CONFIGURATION_INCOMPLETE');
 const oldId=randomUUID();eq((await scalar(a,'select public.capacity_test_admit_v1($1,$2,$3,$4)',['3'.repeat(64),'4'.repeat(64),'token-current',oldId])).status,'ADMITTED');eq(await scalar(a,'select public.capacity_test_finish_v1($1)',[oldId]),true,'legacy compatibility while inactive');
 await admin.query(`insert into ${schema}.server_principals(id,credential_hash,lane,enabled,project_id,branch,candidate_sha,run_id,expires_at) values($1,$2,'production',true,$3,$4,null,null,clock_timestamp()+interval '1 hour'),($5,$6,'engineering',true,$3,$4,$7,'900-1',clock_timestamp()+interval '1 hour')`,[prod,hash(prodToken),project,branch,eng,hash(engToken),sha]);
 await assert.rejects(admin.query(`insert into ${schema}.server_principals(id,credential_hash,lane,enabled,project_id,branch,expires_at) values($1,$2,'engineering',true,$3,$4,clock_timestamp()+interval '1 hour')`,[randomUUID(),'f'.repeat(64),project,branch]),/check constraint/);checks++;
 await admin.query(`insert into ${schema}.capacity_execution_policy values(true,24,20,4,2,1,1)`);
 await admin.query(`update ${schema}.provider_accounts set enabled=true,required_methods=case when provider='alchemy' then array['getBalance'] else array['getTransactionsForAddress'] end where provider in('alchemy','helius')`);
 for(const [id,provider]of [[alchemy,'alchemy'],[helius,'helius']]){
  await admin.query(`insert into ${schema}.provider_billing_windows values($1,$2,date_trunc('month',clock_timestamp()),date_trunc('month',clock_timestamp())+interval '1 month',least(clock_timestamp()+interval '1 hour',date_trunc('month',clock_timestamp())+interval '1 month'),100000,1000,20000,50000,clock_timestamp()-interval '1 second','synthetic-disposable-fixture',true)`,[id,provider]);
  await admin.query(`insert into ${schema}.provider_rate_windows values($1,1,1000,100,900,100000,10000,90000,true,'synthetic-disposable-fixture'),($1,60,10000,1000,9000,1000000,100000,900000,true,'synthetic-disposable-fixture')`,[id]);
 }
 await admin.query(`insert into ${schema}.provider_method_weights(window_id,method,billing_base_units,tcu_base_units,verified,verification_source) values($1,'getBalance',10,20,true,'synthetic-disposable-fixture')`,[alchemy]);
 await admin.query(`insert into ${schema}.provider_method_weights values($1,'getTransactionsForAddress',0,10,1,0,100,1000,1000,true,10,true,'synthetic-disposable-fixture')`,[helius]);
 // Required method completeness is not satisfied by some unrelated priced method.
 await admin.query(`update ${schema}.provider_accounts set required_methods=array['getBalance','unknownRequired'] where provider='alchemy'`);eq((await scalar(admin,`select ${schema}.activate_capacity_v1()`)).status,'CAPACITY_CONFIGURATION_INCOMPLETE');await admin.query(`update ${schema}.provider_accounts set required_methods=array['getBalance'] where provider='alchemy'`);
 eq((await scalar(admin,`select ${schema}.activate_capacity_v1()`)).status,'ACTIVE');
 for(const table of ['leases','counters','response_cache']){eq(await scalar(admin,`select has_table_privilege('service_role','${schema}.${table}','INSERT') or has_table_privilege('service_role','${schema}.${table}','UPDATE') or has_table_privilege('service_role','${schema}.${table}','DELETE')`),false);await assert.rejects(a.query(`delete from ${schema}.${table}`),/permission denied/);checks++;}
 await assert.rejects(a.query(`select * from ${schema}.server_principals`),/permission denied/);checks++;
 await assert.rejects(a.query(`select ${schema}.activate_capacity_v1()`),/permission denied/);checks++;
 await assert.rejects(a.query(`select ${schema}.legacy_admit_v1($1,$2,$3,$4)`,['5'.repeat(64),'6'.repeat(64),'creator',randomUUID()]),/permission denied/);checks++;
 eq((await scalar(a,'select public.capacity_test_admit_v1($1,$2,$3,$4)',['5'.repeat(64),'6'.repeat(64),'creator',randomUUID()])).status,'SERVER_CREDENTIAL_REQUIRED');
 eq((await scalar(a,'select public.capacity_test_debit_v1($1,$2,$3,$4)',[randomUUID(),'rpc','alchemy',1])).status,'SERVER_CREDENTIAL_REQUIRED');eq(await scalar(a,'select public.capacity_test_finish_v1($1)',[randomUUID()]),false);
 for(const [token,candidate,run]of [[prodToken,sha,'900-1'],['X'.repeat(64),sha,'900-1'],[engToken,'b'.repeat(40),'900-1'],[engToken,sha,'901-1'],[engToken,null,null]])eq((await admitEng(randomUUID(),'7'.repeat(64),token,candidate,run)).status,'SERVER_AUTH_REQUIRED');
 eq((await admitProd(randomUUID(),'7'.repeat(64),engToken)).status,'SERVER_AUTH_REQUIRED');eq((await admitProd(randomUUID(),'7'.repeat(64),prodToken,'production')).status,'RELEASE_NOT_AUTHORIZED');
 // Mirror the bounded intelligence route policy in the isolated capacity schema.
 await admin.query(`insert into ${schema}.policy(route,rpc_limit,market_limit,other_limit,deadline_seconds,cache_seconds,worker) values('token-investigation',18,0,0,40,15,true) on conflict(route) do nothing`);
 // Historical workers share the existing token-investigation worker policy.
 const workerIds=[randomUUID(),randomUUID()];
 const workerAdmit=(c,id,i)=>scalar(c,'select public.capacity_test_admit_engineering_v1($1,$2,$3,$4,$5,$6,$7,$8,$9)',[String(i+70).padStart(64,'0'),String(i+80).padStart(64,'0'),'token-investigation',id,sha,'900-1',project,branch,engToken]);
 const workers=await Promise.all([workerAdmit(a,workerIds[0],0),workerAdmit(b,workerIds[1],1)]);
 eq(workers.map(x=>x.status).sort(),['ADMITTED','CONCURRENT_LIMIT']);
 const workerId=workerIds[workers.findIndex(x=>x.status==='ADMITTED')];
 let simulatedDispatches=0;
 const charge=await debit(a,workerId,'helius',[{method:'getTransactionsForAddress',calls:1,maxResults:1}]);
 eq(charge.status,'ADMITTED');if(charge.status==='ADMITTED')simulatedDispatches++;
 eq(charge.logicalCalls,simulatedDispatches);
 eq(await finish(workerId,engToken),true);
 console.log('PASS historical worker concurrent capacity and admitted logical dispatch fixture');
 const pid=randomUUID(),eid=randomUUID();eq((await admitProd(pid)).status,'ADMITTED');eq((await admitEng(eid)).status,'ADMITTED','identical client/key must be isolated across authenticated lanes');eq((await admitEng(randomUUID())).status,'DUPLICATE');

 // Non-RPC market/other traffic keeps original bounded technical controls.
 const otherId=randomUUID(),marketId=randomUUID();
 eq((await scalar(a,'select public.capacity_test_admit_engineering_v1($1,$2,$3,$4,$5,$6,$7,$8,$9)',['2'.repeat(64),'e'.repeat(64),'current-liquidity',otherId,sha,'900-1',project,branch,engToken])).status,'ADMITTED');
 const nonRpc=(id,kind,provider,methods,token)=>scalar(a,'select public.capacity_test_debit_v2($1,$2,$3,$4,$5)',[id,kind,provider,JSON.stringify(methods),token]);
 for(let n=0;n<4;n++)eq((await nonRpc(otherId,'other','other',[],engToken)).status,'ADMITTED');eq((await nonRpc(otherId,'other','other',[],engToken)).status,'REQUEST_BUDGET');
 eq((await nonRpc(otherId,'other','market',[],engToken)).status,'INVALID');eq((await nonRpc(otherId,'other','other',[{method:'getBalance',calls:1}],engToken)).status,'INVALID');
 eq((await scalar(a,'select public.capacity_test_admit_v3($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',['2'.repeat(64),'f'.repeat(64),'token-liquidity',marketId,'preview',sha,'dpl_capacityfixture123456',project,branch,prodToken])).status,'ADMITTED');
 eq((await nonRpc(marketId,'market','market',[],prodToken)).status,'ADMITTED');eq((await nonRpc(marketId,'market','market',[],prodToken)).status,'REQUEST_BUDGET');
 eq((await nonRpc(marketId,'market','other',[],prodToken)).status,'INVALID');eq((await nonRpc(marketId,'rpc','market',[],prodToken)).status,'INVALID');eq(await finish(otherId,engToken),true);eq(await finish(marketId,prodToken),true);
 // Engineering's lease ceiling cannot fill production-reserved server slots.
 const temporary=[];for(let n=0;n<3;n++){const id=randomUUID();temporary.push(id);eq((await admitEng(id,String(30+n).padStart(64,'0'))).status,'ADMITTED');}
 eq((await admitEng(randomUUID(),'34'.padStart(64,'0'))).status,'CONCURRENT_LIMIT');const productionSlot=randomUUID();eq((await admitProd(productionSlot,'35'.padStart(64,'0'))).status,'ADMITTED');for(const id of temporary)eq(await finish(id,engToken),true);eq(await finish(productionSlot,prodToken),true);
 eq((await debit(a,pid,'alchemy',[{method:'getBalance',calls:1}],engToken)).status,'LEASE_EXPIRED','engineering cannot charge a production UUID');eq(await finish(pid,engToken),false,'engineering cannot delete/cache a production lease');
 for(const [maxResults,expected]of [[1,'10'],[100,'10'],[101,'20'],[1000,'100'],[undefined,'100']]){const m={method:'getTransactionsForAddress',calls:1,...(maxResults===undefined?{}:{maxResults})};const r=await debit(a,eid,'helius',[m]);eq(r.status,'ADMITTED');eq(r.billingUnits,expected);eq(r.throughputUnits,'1');}
 let r=await debit(a,eid,'helius',[{method:'getTransactionsForAddress',calls:1,responseType:'signatures',maxResults:1000}]);eq(r.status,'ADMITTED');eq(r.billingUnits,'10');
 r=await debit(a,eid,'helius',[{method:'getTransactionsForAddress',calls:2,maxResults:101}]);eq(r.billingUnits,'40');eq(r.logicalCalls,2);

 // Method-family limits apply in addition to provider-wide limits, not instead.
 await admin.query(`insert into ${schema}.provider_method_weights(window_id,method,billing_base_units,tcu_base_units,verified,verification_source,rate_group) values($1,'getAssetsByOwner',10,30,true,'synthetic-disposable-fixture','das')`,[helius]);
 eq((await debit(a,eid,'helius',[{method:'getAssetsByOwner',calls:1}])).status,'POLICY_UNAVAILABLE','a nondefault family needs its own verified rate policy');eq((await scalar(a,'select public.capacity_test_capacity_status_v1($1)',[engToken])).status,'POLICY_UNAVAILABLE','status must expose incomplete optional-family configuration');
 await admin.query(`insert into ${schema}.provider_rate_windows(window_id,window_seconds,max_requests,production_reserved_requests,engineering_max_requests,max_tcu,production_reserved_tcu,engineering_max_tcu,verified,verification_source,rate_group) values($1,1,1000,100,900,100000,10000,90000,true,'synthetic-disposable-fixture','das'),($1,3600,2,1,1,100,20,80,true,'synthetic-disposable-fixture','das')`,[helius]);
 eq((await debit(a,eid,'helius',[{method:'getAssetsByOwner',calls:1}])).status,'ADMITTED');eq((await debit(a,eid,'helius',[{method:'getAssetsByOwner',calls:1}])).status,'CAPACITY_RATE_LIMIT');eq((await debit(a,pid,'helius',[{method:'getAssetsByOwner',calls:1}],prodToken)).status,'ADMITTED','engineering family exhaustion preserves production family reserve');
 eq((await debit(a,eid,'helius',[{method:'getTransactionsForAddress',calls:1,maxResults:1}])).status,'ADMITTED','DAS exhaustion does not silently exhaust the independent RPC family');
 await admin.query(`update ${schema}.provider_method_weights set max_batch_calls=1 where window_id=$1 and method='getTransactionsForAddress'`,[helius]);eq((await debit(a,eid,'helius',[{method:'getTransactionsForAddress',calls:2,maxResults:101}])).status,'INVALID','method batch restriction is computed from the whole requested batch');
 const hostedToken='H'.repeat(64),hostedRun='hosted:dpl_hostedfixture123456',hostedId=randomUUID();
 await admin.query(`insert into ${schema}.server_principals(id,credential_hash,lane,enabled,project_id,branch,candidate_sha,run_id,expires_at) values($1,$2,'engineering',true,$3,$4,$5,$6,clock_timestamp()+interval '1 hour')`,[randomUUID(),hash(hostedToken),project,branch,sha,hostedRun]);
 eq((await admitEng(hostedId,'9'.repeat(64),hostedToken,sha,hostedRun)).status,'ADMITTED');eq((await admitEng(randomUUID(),'a'.repeat(64),hostedToken,sha,'900-1')).status,'SERVER_AUTH_REQUIRED');eq(await finish(hostedId,hostedToken),true);
 const before=await scalar(admin,`select count(*) from ${schema}.capacity_debit_log`);
 for(const methods of [[{method:'getBalance',calls:1,cost:0}],[{method:'getTransactionsForAddress',calls:101}],[{method:'getTransactionsForAddress',calls:1,maxResults:0}],[{method:'getTransactionsForAddress',calls:1,maxResults:1001}],[{method:'getTransactionsForAddress',calls:1,maxResults:'1'}],[{method:'getTransactionsForAddress',calls:1,responseType:'anything'}]])eq((await debit(a,eid,'helius',methods)).status,'INVALID');
 eq((await debit(a,eid,'helius',[{method:'unknownMethod',calls:1}])).status,'POLICY_UNAVAILABLE');eq((await debit(a,eid,'helius',[{method:'getTransactionsForAddress',calls:1,maxResults:1},{method:'unknownMethod',calls:1}])).status,'POLICY_UNAVAILABLE','a later unknown batch leg must roll back all earlier priced legs');eq((await debit(a,pid,'alchemy',[{method:'unknownMethod',calls:1}],prodToken)).status,'POLICY_UNAVAILABLE');eq(await scalar(admin,`select count(*) from ${schema}.capacity_debit_log`),before,'denied requests must not partially charge');
 await admin.query(`update ${schema}.provider_billing_windows set valid_until=clock_timestamp()-interval '1 second' where id=$1`,[alchemy]);eq((await debit(a,pid,'alchemy',[{method:'getBalance',calls:1}],prodToken)).status,'POLICY_UNAVAILABLE');await admin.query(`update ${schema}.provider_billing_windows set valid_until=clock_timestamp()+interval '1 hour' where id=$1`,[alchemy]);

 // Monitoring must not silently select the newest overlapping/future window.
 const overlap=randomUUID();await admin.query(`insert into ${schema}.provider_billing_windows(id,provider,starts_at,ends_at,valid_until,total_units,baseline_used_units,production_reserved_units,engineering_max_units,verified_at,verification_source,enabled) select $1,provider,starts_at,ends_at,valid_until,total_units,baseline_used_units,production_reserved_units,engineering_max_units,verified_at,'synthetic-overlap',true from ${schema}.provider_billing_windows where id=$2`,[overlap,alchemy]);
 let unhealthy=await scalar(a,'select public.capacity_test_capacity_status_v1($1)',[engToken]);eq(unhealthy.status,'POLICY_UNAVAILABLE');eq(unhealthy.providers.find(x=>x.provider==='alchemy').currentWindowCount,2);eq(unhealthy.providers.find(x=>x.provider==='alchemy').remainingTotalUnits,null);eq((await debit(a,pid,'alchemy',[{method:'getBalance',calls:1}],prodToken)).status,'POLICY_UNAVAILABLE');
 await admin.query(`update ${schema}.provider_billing_windows set enabled=false where id=$1`,[overlap]);await admin.query(`update ${schema}.provider_billing_windows set verified_at=clock_timestamp()+interval '5 minutes' where id=$1`,[alchemy]);unhealthy=await scalar(a,'select public.capacity_test_capacity_status_v1($1)',[engToken]);eq(unhealthy.status,'POLICY_UNAVAILABLE');eq(unhealthy.providers.find(x=>x.provider==='alchemy').futureVerifiedWindowCount,1);eq((await debit(a,pid,'alchemy',[{method:'getBalance',calls:1}],prodToken)).status,'POLICY_UNAVAILABLE');await admin.query(`update ${schema}.provider_billing_windows set verified_at=clock_timestamp()-interval '1 second' where id=$1`,[alchemy]);
 // Independent backends contend for the final engineering allocation atomically.
 await admin.query(`update ${schema}.provider_billing_windows set total_units=100,baseline_used_units=0,production_reserved_units=90,engineering_max_units=10 where id=$1`,[alchemy]);
 const backends=await Promise.all([scalar(a,'select pg_backend_pid()'),scalar(b,'select pg_backend_pid()')]);assert.notEqual(...backends);checks++;
 const debits=await Promise.all([debit(a,eid,'alchemy',[{method:'getBalance',calls:1}]),debit(b,eid,'alchemy',[{method:'getBalance',calls:1}])]);eq(debits.map(x=>x.status).sort(),['ADMITTED','CAPACITY_EXHAUSTED']);eq((await debit(a,pid,'alchemy',[{method:'getBalance',calls:1}],prodToken)).status,'ADMITTED','engineering exhaustion must preserve production allocation');

 // Raising approved configuration permits more work without resetting usage,
 // changing principal authentication, changing code or deleting the audit log.
 const functionBefore=await scalar(admin,"select pg_get_functiondef('public.capacity_test_debit_v2(uuid,text,text,jsonb,text)'::regprocedure)");
 eq(await scalar(admin,`select units::text from ${schema}.billing_usage where window_id=$1 and lane='engineering'`,[alchemy]),'10');
 await admin.query(`update ${schema}.provider_billing_windows set total_units=120,engineering_max_units=30 where id=$1`,[alchemy]);
 eq(await scalar(admin,`select units::text from ${schema}.billing_usage where window_id=$1 and lane='engineering'`,[alchemy]),'10','configuration increase must never reset already charged usage');
 r=await debit(a,eid,'alchemy',[{method:'getBalance',calls:1}]);eq(r.status,'ADMITTED');eq(r.newAlertThresholds,[],'threshold notifications are deduplicated per billing window and lane');
 eq(await scalar(admin,`select units::text from ${schema}.billing_usage where window_id=$1 and lane='engineering'`,[alchemy]),'20');
 eq(await scalar(admin,"select pg_get_functiondef('public.capacity_test_debit_v2(uuid,text,text,jsonb,text)'::regprocedure)"),functionBefore);
 eq(await scalar(admin,`select count(*)::int from ${schema}.capacity_alerts where window_id=$1 and lane='engineering'`,[alchemy]),3,'the earlier final allocation crossed80/95/100 once, never three duplicate notification sets');
 // Namespaced cache reuse must not leak a production body into engineering.
 eq(await finish(pid,prodToken,{fixture:'production-only'}),true);eq((await admitProd(randomUUID())).status,'CACHED');eq(await finish(eid,engToken),true);
 const freshEng=randomUUID();eq((await admitEng(freshEng)).status,'ADMITTED');
 const status=await scalar(a,'select public.capacity_test_capacity_status_v1($1)',[engToken]);eq(status.capacityLane,'engineering');eq(JSON.stringify(status).includes(prodToken)||JSON.stringify(status).includes(engToken)||JSON.stringify(status).includes(hash(prodToken)),false);
 // Expiry cannot be bypassed by a still-known lease identifier.
 await admin.query(`update ${schema}.leases set expires_at=clock_timestamp()-interval '1 second' where id=$1`,[freshEng]);eq((await debit(a,freshEng,'helius',[{method:'getTransactionsForAddress',calls:1,maxResults:1}])).status,'LEASE_EXPIRED');
 for(const role of ['anon','authenticated']){await b.query('reset role');await b.query('set role '+role);await assert.rejects(b.query('select public.capacity_test_capacity_status_v1($1)',[engToken]),/permission denied/);checks++;}
 await b.query('reset role');await b.query('set role service_role');
 eq(await scalar(admin,`select bool_and(prosecdef and proconfig @>array['search_path=pg_catalog']) from pg_proc where pronamespace='public'::regnamespace and proname in('capacity_test_admit_v3','capacity_test_admit_engineering_v1','capacity_test_debit_v2','capacity_test_finish_v2','capacity_test_capacity_status_v1')`),true);

 // Trailing windows cross fixed bucket boundaries without permitting a 2x burst.
 await admin.query(`insert into ${schema}.provider_method_weights(window_id,method,billing_base_units,tcu_base_units,verified,verification_source,rate_group) values($1,'getBoundaryFixture',1,1,true,'synthetic-disposable-fixture','boundary')`,[helius]);
 await admin.query(`insert into ${schema}.provider_rate_windows(window_id,window_seconds,max_requests,production_reserved_requests,engineering_max_requests,max_tcu,production_reserved_tcu,engineering_max_tcu,verified,verification_source,rate_group) values($1,1,2,1,1,2,1,1,true,'synthetic-disposable-fixture','boundary')`,[helius]);
 await assert.rejects(a.query(`insert into ${schema}.rate_debit_events(window_id,rate_group,window_seconds,lane,principal_id,requests,tcu,charged_at) values($1,'boundary',1,'engineering',$2,1,1,clock_timestamp())`,[helius,eng]),/permission denied/);checks++;
 // Align once to prove a prior-bucket receipt is still inside the trailing second.
 await admin.query(`select pg_sleep((1-extract(epoch from clock_timestamp())%1+0.05)::double precision)`);
 await admin.query(`insert into ${schema}.rate_debit_events(window_id,rate_group,window_seconds,lane,principal_id,requests,tcu,charged_at) values($1,'boundary',1,'engineering',$2,1,1,date_trunc('second',clock_timestamp())-interval '0.01 seconds')`,[helius,eng]);
 eq(await scalar(admin,`select bool_and(floor(extract(epoch from charged_at))<floor(extract(epoch from clock_timestamp()))) from ${schema}.rate_debit_events where rate_group='boundary'`),true,'proof receipt belongs to preceding fixed bucket');
 const boundaryId=randomUUID(),boundaryProdId=randomUUID();eq((await admitEng(boundaryId,'e'.repeat(64))).status,'ADMITTED');eq((await admitProd(boundaryProdId,'f'.repeat(64))).status,'ADMITTED');
 let rejected=await debit(a,boundaryId,'helius',[{method:'getBoundaryFixture',calls:1}]);eq(rejected.status,'CAPACITY_RATE_LIMIT');eq(rejected.quotaWindowSeconds,1);eq(rejected.retryAfter,1);
 eq((await debit(a,boundaryProdId,'helius',[{method:'getBoundaryFixture',calls:1}],prodToken)).status,'ADMITTED','2/s DAS-like family permits production1 plus engineering1');
 eq((await debit(a,boundaryProdId,'helius',[{method:'getBoundaryFixture',calls:1}],prodToken)).status,'CAPACITY_RATE_LIMIT','cannot burst across a fixed bucket boundary');
 await admin.query(`update ${schema}.rate_debit_events set charged_at=clock_timestamp()-interval '1.01 seconds' where window_id=$1 and rate_group='boundary'`,[helius]);
 eq((await debit(a,boundaryId,'helius',[{method:'getBoundaryFixture',calls:1}])).status,'ADMITTED','elapsed full trailing window restores engineering capacity');
 eq((await debit(a,boundaryProdId,'helius',[{method:'getBoundaryFixture',calls:1}],prodToken)).status,'ADMITTED');
 eq((await debit(a,boundaryId,'helius',[{method:'getBoundaryFixture',calls:1}])).status,'CAPACITY_RATE_LIMIT');
 const previousBillingWindow=randomUUID();
 await admin.query(`insert into ${schema}.provider_billing_windows(id,provider,starts_at,ends_at,valid_until,total_units,baseline_used_units,production_reserved_units,engineering_max_units,verified_at,verification_source,enabled) values($1,'helius',clock_timestamp()-interval '2 days',clock_timestamp()-interval '0.05 seconds',clock_timestamp()-interval '0.1 seconds',100000,1000,20000,50000,clock_timestamp()-interval '1 day','synthetic-prior-billing-window',false)`,[previousBillingWindow]);
 await admin.query(`update ${schema}.rate_debit_events set charged_at=clock_timestamp()-interval '3 seconds' where rate_group='boundary'`);
 await admin.query(`insert into ${schema}.rate_debit_events(window_id,rate_group,window_seconds,lane,principal_id,requests,tcu,charged_at) values($1,'boundary',1,'engineering',$2,1,1,clock_timestamp()-interval '0.1 seconds')`,[previousBillingWindow,eng]);
 eq((await debit(a,boundaryId,'helius',[{method:'getBoundaryFixture',calls:1}])).status,'CAPACITY_RATE_LIMIT','financial window rollover cannot reset provider rolling capacity');
 await admin.query(`insert into ${schema}.provider_rate_windows select window_id,2,max_requests,production_reserved_requests,engineering_max_requests,max_tcu,production_reserved_tcu,engineering_max_tcu,verified,verification_source,rate_group,request_counting from ${schema}.provider_rate_windows where window_id=$1 and rate_group='boundary' and window_seconds=1`,[helius]);
 eq((await debit(a,boundaryId,'helius',[{method:'getBoundaryFixture',calls:1}])).status,'CAPACITY_RATE_LIMIT','changing policy duration retains prior dispatch charges');
 await admin.query(`update ${schema}.rate_debit_events set charged_at=clock_timestamp()-interval '2.01 seconds' where rate_group='boundary'`);
 eq((await debit(a,boundaryId,'helius',[{method:'getBoundaryFixture',calls:1}])).status,'ADMITTED');
 const slidingStatus=await scalar(a,'select public.capacity_test_capacity_status_v1($1)',[engToken]);eq(slidingStatus.providers.find(x=>x.provider==='helius').rates.find(x=>x.group==='boundary').enforcement,'sliding');
 eq(await finish(boundaryId,engToken),true);eq(await finish(boundaryProdId,prodToken),true);

 const ledgerCount=await scalar(admin,`select count(*) from ${schema}.capacity_debit_log`);
 await admin.query(`update ${schema}.capacity_debit_log set charged_at=clock_timestamp()-interval '3 days'`);
 await admin.query(`insert into ${schema}.counters values('http','old-fixture',60,floor(extract(epoch from clock_timestamp()-interval '3 days'))::bigint/60,1)`);
 const maintenanceLease=randomUUID();eq((await admitEng(maintenanceLease,'b'.repeat(64))).status,'ADMITTED');
 eq(await scalar(admin,`select count(*) from ${schema}.capacity_debit_log`),ledgerCount,'two-day abuse maintenance must not purge monthly billing history');eq(await scalar(admin,`select count(*)::int from ${schema}.counters where identity='old-fixture'`),0);
 eq((await scalar(admin,`select ${schema}.deactivate_capacity_v1()`)).status,'ACTIVE_LEASES_WAIT','rollback must require a quiescent request boundary');eq(await scalar(admin,`select active from ${schema}.capacity_state`),true);eq(await finish(maintenanceLease,engToken),true);
 eq((await scalar(admin,`select ${schema}.deactivate_capacity_v1()`)).status,'INACTIVE_LEGACY_RESTORED');eq(await scalar(admin,`select count(*) from ${schema}.capacity_debit_log`)>0,true,'rollback retains all accounting evidence');
 await admin.query(`delete from ${schema}.capacity_state`);eq((await admitEng(randomUUID(),'c'.repeat(64))).status,'CAPACITY_NOT_ACTIVE');eq((await scalar(a,'select public.capacity_test_admit_v1($1,$2,$3,$4)',['c'.repeat(64),'d'.repeat(64),'creator',randomUUID()])).status,'SERVER_CREDENTIAL_REQUIRED','missing activation state fails closed instead of restoring legacy access');
 console.log(JSON.stringify({status:'PASS',checks,providerRequests:0,independentBackends:backends,engineeringCannotSpendProductionReserve:true,legacyAndDirectDmlEscapeBlocked:true,exactEngineeringScope:true,methodWeightedResultBoundedBilling:true,unknownPoliciesFailClosedBothLanes:true,sourceMigrationOnlyNoHostedActivation:true}));
}finally{await Promise.all([admin.end(),a.end(),b.end()]);}
